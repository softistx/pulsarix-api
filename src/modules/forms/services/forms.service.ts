import { requireShipped } from "../../../core/languages";
import { invalid } from "../../../core/shared/errors";
import { isShipped, shippedLanguages } from "../../../i18n/shipped";
import { foldedName, globalFields } from "../../fields/public";
import {
  formHasRequests,
  formInUse,
  formNameTaken,
  formNotPublished,
  tooManyForms,
} from "../forms.errors";
import { writingForms } from "../forms.lock";
import { storedForm, writableForm } from "../forms.reads";
import {
  type FormsMongo,
  formHasRequestsSent,
  formIsUsed,
} from "../forms.registry";
import {
  entriesOf,
  keepEntries,
  writeDraft,
} from "../forms.translation-records";
import type {
  FormDocument,
  FormLanguage,
  FormPreset,
  FormProcessing,
} from "../models";
import {
  type DefinitionInput,
  emptyEntry,
  griddedDefinition,
  languagesNamed,
  linkIssues,
  MAX_LANGUAGES,
  presetDefinition,
  refreshedLinks,
  structureIssues,
  textIn,
  textSlots,
  toDefinition,
  without,
} from "../rules";

export const MAX_FORMS = 50;

export interface CreateFormRow {
  name: string;
  preset: FormPreset;
  mainLanguage: FormLanguage;
  processing: FormProcessing;
}

type NewForm = Pick<
  FormDocument,
  | "name"
  | "preset"
  | "processing"
  | "mainLanguage"
  | "languages"
  | "draft"
  | "humanSources"
>;

// The organisation's forms, but for their publication and their links.
export class FormsService {
  constructor(private readonly mongo: FormsMongo) {}

  get(id: string): Promise<FormDocument> {
    return storedForm(this.mongo, id);
  }

  list(includeArchived: boolean) {
    return this.mongo.db.forms.findMany({
      filter: includeArchived ? {} : { archivedAt: null },
      sort: { nameKey: 1 },
    });
  }

  create(row: CreateFormRow): Promise<FormDocument> {
    const { preset, mainLanguage, processing } = row;
    const name = this.named(row.name);
    requireShipped("mainLanguage", mainLanguage);
    const draft = presetDefinition(preset, mainLanguage);
    const shipped = shippedLanguages().map(({ code }) => code);
    const listed = new Set([mainLanguage, ...shipped]);
    return writingForms(this.mongo, (tx) =>
      this.insert(tx, {
        name,
        preset,
        processing,
        mainLanguage,
        languages: [...listed].slice(0, MAX_LANGUAGES),
        draft,
        humanSources: [],
      }),
    );
  }

  // A copy of the draft, under another name, never published.
  duplicate(id: string, given: string) {
    const name = this.named(given);
    return writingForms(this.mongo, async (tx) => {
      const source = await storedForm(tx, id);
      const { preset, mainLanguage, languages, draft, humanSources } = source;
      const copy = await this.insert(tx, {
        name,
        preset,
        processing: source.processing,
        mainLanguage,
        languages,
        draft,
        humanSources,
      });
      await keepEntries(tx, copy._id, await entriesOf(tx, source._id));
      return copy;
    });
  }

  rename(id: string, given: string) {
    const name = this.named(given);
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, id);
      await this.freeName(tx, name, form.id);
      return tx.db.forms.update(form._id, {
        name,
        nameKey: foldedName(name),
      });
    });
  }

  // The definition is saved whole. `version` is the form's as read.
  saveDraft(
    id: string,
    version: number,
    input: DefinitionInput,
  ): Promise<FormDocument> {
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, id, version);
      // A language retired since the draft was written may stay on it.
      const kept = languagesNamed(form.draft).add(form.mainLanguage);
      const linked = await this.sources(tx);
      const { definition, issues } = toDefinition(
        input,
        (language) => isShipped(language) || kept.has(language),
        { stored: form.draft, main: form.mainLanguage, linked },
      );
      issues.push(...structureIssues(definition));
      issues.push(...linkIssues(definition, linked, form.draft));
      if (issues.length > 0) throw invalid(issues);
      return writeDraft(tx, form, definition);
    });
  }

  // The draft becomes the published version again.
  discard(id: string): Promise<FormDocument> {
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, id);
      const published = form.publishedVersionId
        ? await tx.db.formVersions.findById(form.publishedVersionId)
        : null;
      if (!published) throw formNotPublished();
      // The version's automatic texts go back beside the draft, reviewed.
      // Its linked questions are copied from their fields as they are now.
      const draft = refreshedLinks(
        griddedDefinition(without(published.definition, published.automatic)),
        await this.sources(tx),
        form.mainLanguage,
      );
      const restored = published.automatic.map((text) => {
        const found = textSlots(published.definition).find(
          (slot) => slot.path === text.path,
        );
        return {
          ...emptyEntry(text.path, text.language, text.sourceHash),
          text: textIn(found?.texts ?? [], text.language) ?? null,
          reviewed: true,
        };
      });
      return writeDraft(tx, form, draft, restored);
    });
  }

  // Only a form no request was sent with: its versions stay, its links go.
  delete(id: string): Promise<boolean> {
    return writingForms(this.mongo, async (tx) => {
      const form = await storedForm(tx, id);
      if (await formIsUsed(tx, form.id)) throw formInUse();
      if (await formHasRequestsSent(tx, form.id)) throw formHasRequests();
      await tx.db.formTranslations.deleteMany({ formId: form._id });
      await tx.db.projectForms.deleteMany({ formId: form._id });
      await tx.db.forms.hardDelete(form._id);
      return true;
    });
  }

  // What offers it offers it no more, its requests stay. Archiving twice changes
  // nothing.
  archive(id: string): Promise<FormDocument> {
    return writingForms(this.mongo, async (tx) => {
      const form = await storedForm(tx, id);
      if (form.archivedAt) return form;
      return tx.db.forms.update(form._id, { archivedAt: new Date() });
    });
  }

  restore(id: string): Promise<FormDocument> {
    return writingForms(this.mongo, async (tx) => {
      const form = await storedForm(tx, id);
      if (!form.archivedAt) return form;
      await this.roomForOne(tx);
      return tx.db.forms.update(form._id, { archivedAt: null });
    });
  }

  setProcessing(id: string, processing: FormProcessing) {
    return writingForms(this.mongo, async (tx) => {
      const form = await writableForm(tx, id);
      return tx.db.forms.update(form._id, { processing });
    });
  }

  private async sources(tx: FormsMongo) {
    const fields = await globalFields(tx);
    return new Map(fields.map((field) => [field.id, field]));
  }

  private named(given: string) {
    const name = given.trim();
    if (!name) {
      throw invalid([{ path: "name", code: "validation.errors.required" }]);
    }
    return name;
  }

  private async freeName(tx: FormsMongo, name: string, except?: string) {
    const taken = await tx.db.forms.findFirst({ nameKey: foldedName(name) });
    if (taken && taken.id !== except) throw formNameTaken(name);
  }

  // Archived forms do not count against the limit.
  private async roomForOne(tx: FormsMongo) {
    const forms = await tx.db.forms.findMany({ filter: { archivedAt: null } });
    if (forms.length >= MAX_FORMS) throw tooManyForms(MAX_FORMS);
  }

  private async insert(tx: FormsMongo, row: NewForm) {
    await this.roomForOne(tx);
    await this.freeName(tx, row.name);
    return tx.db.forms.create({
      ...row,
      nameKey: foldedName(row.name),
      archivedAt: null,
    });
  }
}

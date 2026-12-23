import type { ObjectId } from "mongodb";
import { requireShipped } from "../../../core/languages/languages.rules";
import { invalid } from "../../../core/shared/errors";
import { wantedProject } from "../../../core/shared/ids";
import { isShipped, shippedLanguages } from "../../../i18n/shipped";
import { foldedName } from "../../fields/public";
import {
  formInUse,
  formNameTaken,
  formNotPublished,
  tooManyForms,
} from "../forms.errors";
import { writingForms } from "../forms.lock";
import { ownedForm } from "../forms.reads";
import { type FormsMongo, formIsUsed } from "../forms.registry";
import {
  entriesOf,
  keepEntries,
  writeDraft,
} from "../forms.translation-records";
import type { FormDocument, FormLanguage, FormPreset } from "../models";
import {
  type DefinitionInput,
  emptyEntry,
  languagesNamed,
  MAX_LANGUAGES,
  presetDefinition,
  structureIssues,
  textIn,
  textSlots,
  thawed,
  toDefinition,
  without,
} from "../rules";

export const MAX_FORMS = 20;

export interface CreateFormRow {
  projectId: string;
  name: string;
  preset: FormPreset;
  mainLanguage: FormLanguage;
}

type NewForm = Pick<
  FormDocument,
  "name" | "preset" | "mainLanguage" | "languages" | "draft" | "humanSources"
>;

// The forms of the organisation's projects, but for their publication.
export class FormsService {
  constructor(private readonly mongo: FormsMongo) {}

  get(id: string, projectId: string): Promise<FormDocument> {
    return ownedForm(this.mongo, id, projectId);
  }

  create(row: CreateFormRow): Promise<FormDocument> {
    const projectId = wantedProject(row.projectId);
    const { preset, mainLanguage } = row;
    const name = this.named(row.name);
    requireShipped("mainLanguage", mainLanguage);
    const draft = presetDefinition(preset, mainLanguage);
    const shipped = shippedLanguages().map(({ code }) => code);
    const listed = new Set([mainLanguage, ...shipped]);
    return writingForms(this.mongo, projectId, (tx) =>
      this.insert(tx, projectId, {
        name,
        preset,
        mainLanguage,
        languages: [...listed].slice(0, MAX_LANGUAGES),
        draft,
        humanSources: [],
      }),
    );
  }

  // A copy of the draft, under another name, never published.
  duplicate(id: string, projectId: string, given: string) {
    const project = wantedProject(projectId);
    const name = this.named(given);
    return writingForms(this.mongo, project, async (tx) => {
      const source = await ownedForm(tx, id, projectId);
      const { preset, mainLanguage, languages, draft, humanSources } = source;
      const copy = await this.insert(tx, project, {
        name,
        preset,
        mainLanguage,
        languages,
        draft,
        humanSources,
      });
      await keepEntries(tx, copy._id, await entriesOf(tx, source._id));
      return copy;
    });
  }

  rename(id: string, projectId: string, given: string) {
    const project = wantedProject(projectId);
    const name = this.named(given);
    return writingForms(this.mongo, project, async (tx) => {
      const form = await ownedForm(tx, id, projectId);
      await this.freeName(tx, project, name, form.id);
      return tx.db.forms.update(form._id, {
        name,
        nameKey: foldedName(name),
      });
    });
  }

  // The definition is saved whole. `version` is the form's as read.
  saveDraft(
    id: string,
    projectId: string,
    version: number,
    input: DefinitionInput,
  ): Promise<FormDocument> {
    return writingForms(this.mongo, wantedProject(projectId), async (tx) => {
      const form = await ownedForm(tx, id, projectId, version);
      // A language retired since the draft was written may stay on it.
      const kept = languagesNamed(form.draft).add(form.mainLanguage);
      const { definition, issues } = toDefinition(
        input,
        (language) => isShipped(language) || kept.has(language),
      );
      issues.push(...structureIssues(definition));
      if (issues.length > 0) throw invalid(issues);
      return writeDraft(tx, form, definition);
    });
  }

  // The draft becomes the published version again.
  discard(id: string, projectId: string): Promise<FormDocument> {
    return writingForms(this.mongo, wantedProject(projectId), async (tx) => {
      const form = await ownedForm(tx, id, projectId);
      const published = form.publishedVersionId
        ? await tx.db.formVersions.findById(form.publishedVersionId)
        : null;
      if (!published) throw formNotPublished();
      // The version's automatic texts go back beside the draft, reviewed.
      const draft = without(published.definition, published.automatic);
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
      return writeDraft(tx, form, thawed(draft), restored);
    });
  }

  // The versions stay: requests refer to them.
  delete(id: string, projectId: string): Promise<boolean> {
    return writingForms(this.mongo, wantedProject(projectId), async (tx) => {
      const form = await ownedForm(tx, id, projectId);
      if (await formIsUsed(tx, form.id)) throw formInUse();
      await tx.db.formTranslations.deleteMany({ formId: form._id });
      await tx.db.forms.hardDelete(form._id);
      return true;
    });
  }

  private named(given: string) {
    const name = given.trim();
    if (!name) {
      throw invalid([{ path: "name", code: "validation.errors.required" }]);
    }
    return name;
  }

  private async freeName(
    tx: FormsMongo,
    projectId: ObjectId,
    name: string,
    except?: string,
  ) {
    const taken = await tx.db.forms.findFirst({
      projectId,
      nameKey: foldedName(name),
    });
    if (taken && taken.id !== except) throw formNameTaken(name);
  }

  private async insert(tx: FormsMongo, projectId: ObjectId, row: NewForm) {
    const forms = await tx.db.forms.findMany({ filter: { projectId } });
    if (forms.length >= MAX_FORMS) throw tooManyForms(MAX_FORMS);
    await this.freeName(tx, projectId, row.name);
    return tx.db.forms.create({
      ...row,
      projectId,
      nameKey: foldedName(row.name),
    });
  }
}

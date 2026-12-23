import { unshipped } from "../../../core/languages";
import { invalid } from "../../../core/shared/errors";
import { wantedProject } from "../../../core/shared/ids";
import { isShipped } from "../../../i18n/shipped";
import {
  formLanguageHasTexts,
  formLanguageNotListed,
  formMainLanguage,
  formNoProposal,
} from "../forms.errors";
import { writingForms } from "../forms.lock";
import { ownedForm } from "../forms.reads";
import type { FormsMongo } from "../forms.registry";
import {
  entriesOf,
  keepEntries,
  writeDraft,
} from "../forms.translation-records";
import type { FormDocument, FormLanguage } from "../models";
import {
  languagesNamed,
  MAX_LANGUAGES,
  over,
  reviewedIn,
  targetsOf,
  textSlots,
  withoutFailures,
} from "../rules";

// What a person does with a form's languages and translations.
export class TranslationsService {
  constructor(private readonly mongo: FormsMongo) {}

  // A language a person wrote in stays; a removed one's automatic texts go.
  setLanguages(id: string, projectId: string, given: FormLanguage[]) {
    return this.writing(id, projectId, async (tx, form) => {
      const languages = [...new Set(given)];
      if (!languages.includes(form.mainLanguage)) throw formMainLanguage();
      const issues = languages
        .filter((l) => !(isShipped(l) || form.languages.includes(l)))
        .map((l) => unshipped("languages", l));
      issues.push(...over("languages", languages.length, MAX_LANGUAGES));
      if (issues.length > 0) throw invalid(issues);
      const lost = [...languagesNamed(form.draft)].find(
        (l) => !languages.includes(l),
      );
      if (lost) throw formLanguageHasTexts(lost);
      const entries = await entriesOf(tx, form._id);
      await keepEntries(
        tx,
        form._id,
        entries.filter((entry) => languages.includes(entry.language)),
      );
      return tx.db.forms.update(form._id, { languages });
    });
  }

  // The proposal becomes the person's text: a source change then asks for a
  // review and never overwrites it.
  takeProposal(
    id: string,
    projectId: string,
    language: FormLanguage,
    path: string,
  ) {
    return this.writing(id, projectId, async (tx, form) => {
      const draft = structuredClone(form.draft);
      const slot = textSlots(draft).find((s) => s.path === path);
      const entry = (await entriesOf(tx, form._id)).find(
        (e) => e.path === path && e.language === language,
      );
      if (!slot || !entry?.proposal) throw formNoProposal();
      // The person may have removed their text since the proposal was made.
      const text = slot.texts.find((t) => t.language === language);
      if (text) text.label = entry.proposal.text;
      else slot.texts.push({ language, label: entry.proposal.text });
      const updated = await writeDraft(tx, form, draft);
      // A proposal made from an older source is not offered.
      const written = updated.humanSources.find(
        (s) => s.path === path && s.language === language,
      );
      if (written?.sourceHash !== entry.proposal.sourceHash) {
        throw formNoProposal();
      }
      return updated;
    });
  }

  // The form is written, and its `version` changed, only when a person's text
  // was waiting for this review.
  review(id: string, projectId: string, language: FormLanguage) {
    return this.writing(id, projectId, async (tx, form) => {
      if (!targetsOf(form).includes(language)) throw formLanguageNotListed();
      const { entries, humanSources } = reviewedIn(
        form,
        await entriesOf(tx, form._id),
        language,
      );
      await keepEntries(tx, form._id, entries);
      return Bun.deepEquals(humanSources, form.humanSources)
        ? form
        : tx.db.forms.update(form._id, { humanSources });
    });
  }

  // The failed texts of one language, or of all, wait for the translator again.
  retry(id: string, projectId: string, language: FormLanguage | null) {
    return this.writing(id, projectId, async (tx, form) => {
      if (language !== null && !targetsOf(form).includes(language)) {
        throw formLanguageNotListed();
      }
      const entries = await entriesOf(tx, form._id);
      await keepEntries(tx, form._id, withoutFailures(entries, language));
      return form;
    });
  }

  private writing(
    id: string,
    projectId: string,
    work: (tx: FormsMongo, form: FormDocument) => Promise<FormDocument>,
  ) {
    return writingForms(this.mongo, wantedProject(projectId), async (tx) =>
      work(tx, await ownedForm(tx, id, projectId)),
    );
  }
}

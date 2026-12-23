import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { wantedProject } from "../../../core/shared/ids";
import {
  type CustomFieldDocument,
  createFieldIn,
  mergedOptions,
  projectFields,
} from "../../fields/public";
import { writingForms } from "../forms.lock";
import { ownedForm } from "../forms.reads";
import type { FormsMongo } from "../forms.registry";
import { entriesOf, keepEntries } from "../forms.translation-records";
import type { FormDocument } from "../models";
import {
  type BoundFields,
  bound,
  type CustomPlan,
  frozen,
  optionRenames,
  planCustom,
  prunedEntries,
  publicationIssues,
  renamed,
  structureIssues,
  withAutomatic,
} from "../rules";

// Publishing a form: every problem at once, or the missing project fields, the
// new version and the form, all in one transaction.
export class PublicationService {
  constructor(private readonly mongo: FormsMongo) {}

  publish(
    id: string,
    projectId: string,
    by: string,
    version?: number | null,
  ): Promise<FormDocument> {
    const project = wantedProject(projectId);
    return writingForms(this.mongo, project, async (tx) => {
      const form = await ownedForm(tx, id, projectId, version);
      const existing = await projectFields(tx, project);
      const plan = planCustom(form.draft, form.mainLanguage, existing);
      const issues = [
        ...structureIssues(form.draft),
        ...publicationIssues(form.draft, form.mainLanguage),
        ...plan.issues,
      ];
      if (issues.length > 0) throw invalid(issues);
      const fields = await this.fieldsOf(tx, project, existing, plan);
      return this.record(tx, form, fields, by);
    });
  }

  // The project field of each custom form field, the missing ones created.
  private async fieldsOf(
    tx: FormsMongo,
    projectId: ObjectId,
    existing: CustomFieldDocument[],
    plan: CustomPlan,
  ): Promise<BoundFields> {
    const all = [...existing];
    const fields = new Map(plan.found);
    for (const wanted of plan.create) {
      const created = await createFieldIn(tx, all, {
        projectId,
        name: wanted.name,
        kind: wanted.kind,
        options: mergedOptions([], wanted.options) ?? [],
        types: [],
      });
      all.push(created);
      fields.set(wanted.formFieldId, created);
    }
    return fields;
  }

  private async record(
    tx: FormsMongo,
    form: FormDocument,
    fields: BoundFields,
    by: string,
  ) {
    const draft = bound(form.draft, fields);
    // Option ids change with the project's: what is stored by path follows.
    const renames = optionRenames(form.draft, fields);
    const humanSources = renamed(form.humanSources, renames);
    const written = { ...form, draft, humanSources };
    const entries = renamed(await entriesOf(tx, form._id), renames);
    const { definition, added } = withAutomatic(written, entries);
    await keepEntries(tx, form._id, prunedEntries(entries, draft, written));
    const before = await tx.db.formVersions.findMany({
      filter: { formId: form._id },
    });
    const publishedAt = new Date();
    const published = await tx.db.formVersions.create({
      formId: form._id,
      projectId: form.projectId,
      number: before.length + 1,
      definition: frozen(definition, fields),
      automatic: added,
      publishedAt,
      publishedBy: by,
    });
    return tx.db.forms.update(form._id, {
      draft,
      humanSources,
      publishedVersionId: published._id,
      publishedAt,
    });
  }
}

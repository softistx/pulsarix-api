import { toObjectId } from "@softistx/mongo";
import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { idOrInvalid, wantedProject } from "../../../core/shared/ids";
import { projectFields } from "../../fields/public";
import {
  formArchived,
  formInUse,
  formNotLinked,
  tooManyLinks,
} from "../forms.errors";
import { writingLinks } from "../forms.lock";
import { activeLink, storedForm } from "../forms.reads";
import { type FormsMongo, formIsUsed } from "../forms.registry";
import type { FormTab, ProjectFormDocument } from "../models";
import { type MappingInput, mappingsOf, questionsOf } from "../rules";

export const MAX_LINKS = 10;

// Which projects offer which forms, each link with its own tab and mappings.
export class LinksService {
  constructor(private readonly mongo: FormsMongo) {}

  ofProject(projectId: ObjectId) {
    return this.mongo.db.projectForms.findMany({
      filter: { projectId, unlinkedAt: null },
    });
  }

  // Linking again revives the row, with the tab and mappings it had.
  link(projectId: string, formId: string): Promise<ProjectFormDocument> {
    const project = wantedProject(projectId);
    return writingLinks(this.mongo, project, async (tx) => {
      const form = await storedForm(tx, formId);
      if (form.archivedAt) throw formArchived("formId");
      const found = await tx.db.projectForms.findFirst({
        projectId: project,
        formId: form._id,
      });
      if (found && !found.unlinkedAt) return found;
      const linked = await tx.db.projectForms.findMany({
        filter: { projectId: project, unlinkedAt: null },
      });
      if (linked.length >= MAX_LINKS) throw tooManyLinks(MAX_LINKS);
      if (found) {
        return tx.db.projectForms.update(found._id, { unlinkedAt: null });
      }
      return tx.db.projectForms.create({
        projectId: project,
        formId: form._id,
        tab: null,
        mappings: [],
        unlinkedAt: null,
      });
    });
  }

  // Refused while one of the project's widget keys shows the form. The
  // requests sent with it stay.
  unlink(projectId: string, formId: string): Promise<boolean> {
    return this.writing(projectId, formId, async (tx, link) => {
      if (await formIsUsed(tx, formId, projectId)) throw formInUse();
      await tx.db.projectForms.update(link._id, {
        unlinkedAt: new Date(),
      });
      return true;
    });
  }

  setTab(projectId: string, formId: string, tab: FormTab | null) {
    const named = tab && { ...tab, name: tab.name.trim() };
    if (named && !named.name) {
      throw invalid([{ path: "tab.name", code: "validation.errors.required" }]);
    }
    return this.writing(projectId, formId, (tx, link) =>
      tx.db.projectForms.update(link._id, { tab: named }),
    );
  }

  // Replaces the link's mappings.
  setMappings(projectId: string, formId: string, given: MappingInput[]) {
    return this.writing(projectId, formId, async (tx, link) => {
      const { mappings, issues } = mappingsOf(
        given,
        await this.questionsOf(tx, link.formId),
        await projectFields(tx, link.projectId),
      );
      if (issues.length > 0) throw invalid(issues);
      return tx.db.projectForms.update(link._id, { mappings });
    });
  }

  // A mapping may name a question of the published version or of the draft.
  private async questionsOf(tx: FormsMongo, formId: ObjectId) {
    const form = await storedForm(tx, formId.toHexString());
    const published = form.publishedVersionId
      ? await tx.db.formVersions.findById(toObjectId(form.publishedVersionId))
      : null;
    return questionsOf(published?.definition, form.draft);
  }

  private writing<T>(
    projectId: string,
    formId: string,
    work: (tx: FormsMongo, link: ProjectFormDocument) => Promise<T>,
  ): Promise<T> {
    const project = wantedProject(projectId);
    const form = idOrInvalid(formId, "formId");
    return writingLinks(this.mongo, project, async (tx) => {
      const link = await activeLink(tx, project, toObjectId(form));
      if (!link) throw formNotLinked();
      return work(tx, link);
    });
  }
}

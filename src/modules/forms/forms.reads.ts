import type { ObjectId } from "mongodb";
import { idOrInvalid } from "../../core/shared/ids";
import {
  formArchived,
  formNotFound,
  formNotPublished,
  formStale,
} from "./forms.errors";
import type { FormsMongo } from "./forms.registry";
import type { FormDocument } from "./models";

// The organisation's form; `version` given, it must be the one stored.
export async function storedForm(
  mongo: FormsMongo,
  id: string,
  version?: number | null,
) {
  const found = await mongo.db.forms.findById(idOrInvalid(id));
  if (!found) throw formNotFound();
  if (typeof version === "number" && found.version !== version) {
    throw formStale();
  }
  return found;
}

// The form as a write reads it: an archived one takes none.
export async function writableForm(
  mongo: FormsMongo,
  id: string,
  version?: number | null,
) {
  const found = await storedForm(mongo, id, version);
  if (found.archivedAt) throw formArchived();
  return found;
}

// What the form asks as last published, never its draft; an archived form and
// one never published are refused.
export async function publishedForm(mongo: FormsMongo, id: string) {
  const form = await writableForm(mongo, id);
  const version = form.publishedVersionId
    ? await mongo.db.formVersions.findById(form.publishedVersionId)
    : null;
  if (!version) throw formNotPublished("formId");
  const { name, mainLanguage } = form;
  return { name, mainLanguage, definition: version.definition };
}

// The project's link to the form, while it is linked.
export const activeLink = (
  mongo: FormsMongo,
  projectId: ObjectId,
  formId: ObjectId,
) => mongo.db.projectForms.findFirst({ projectId, formId, unlinkedAt: null });

// The forms something of a project lists, in its order.
export interface ProjectFormList {
  projectId: ObjectId;
  formIds: readonly ObjectId[];
}

// `usable`: what the project offers, linked to it, published, not archived and
// not offline.
export interface ListedForm {
  form: FormDocument;
  usable: boolean;
}

// Each list's forms, in its order, those the organisation has no more left out.
// Two reads whatever the number of lists.
export async function listedForms(
  mongo: FormsMongo,
  lists: readonly ProjectFormList[],
): Promise<ListedForm[][]> {
  const wanted = lists.flatMap((list) => [...list.formIds]);
  if (wanted.length === 0) return lists.map(() => []);
  const [forms, links] = await Promise.all([
    mongo.db.forms.findMany({ filter: { _id: { $in: wanted } } }),
    mongo.db.projectForms.findMany({
      filter: {
        projectId: { $in: lists.map((list) => list.projectId) },
        formId: { $in: wanted },
        unlinkedAt: null,
      },
    }),
  ]);
  const byId = new Map(forms.map((form) => [form.id, form]));
  const linked = new Set(
    links.map((link) => `${link.projectId}:${link.formId}`),
  );
  return lists.map(({ projectId, formIds }) =>
    formIds.flatMap((formId) => {
      const form = byId.get(formId.toHexString());
      if (!form) return [];
      const usable =
        linked.has(`${projectId}:${formId}`) &&
        !form.archivedAt &&
        !form.offlineAt &&
        Boolean(form.publishedVersionId);
      return [{ form, usable }];
    }),
  );
}

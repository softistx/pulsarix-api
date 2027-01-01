import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import { grouped } from "../../core/shared/ids";
import { fieldsOfProjects, type ProjectField } from "../fields/public";
import type { ProjectDocument } from "../projects/public";
import type { FormsMongo } from "./forms.registry";
import { translationSetup } from "./forms.translation-setup";
import type {
  AutomaticText,
  FormDocument,
  FormVersionDocument,
  ProjectFormDocument,
} from "./models";
import { capReached } from "./rules/translation-usage.rules";

const idsIn = (ids: readonly string[]) => ({
  $in: ids.map((id) => toObjectId(id)),
});

export function formsLoaders(mongo: () => Promise<FormsMongo>) {
  const linksBy = (key: "projectId" | "formId", current = true) =>
    new DataLoader<string, ProjectFormDocument[]>(async (ids) => {
      const rows = await (await mongo()).db.projectForms.findMany({
        filter: { [key]: idsIn(ids), ...(current && { unlinkedAt: null }) },
        sort: { _id: 1 },
      });
      return grouped(ids, rows, (row) => row[key].toHexString());
    });
  const linksByProject = linksBy("projectId");
  return {
    linksByProject,
    // The unlinked ones too: their mappings still read the old requests.
    everyLinkByProject: linksBy("projectId", false),
    linksByForm: linksBy("formId"),
    // The forms a project offers, by name.
    byProject: new DataLoader<string, FormDocument[]>(async (ids) => {
      const links = await linksByProject.loadMany(ids);
      const each = links.map((one) => (one instanceof Error ? [] : one));
      const forms = await (await mongo()).db.forms.findMany({
        filter: {
          _id: { $in: each.flat().map((link) => link.formId) },
          archivedAt: null,
        },
        sort: { nameKey: 1 },
      });
      return each.map((mine) =>
        forms.filter((form) => mine.some((l) => l.formId.equals(form._id))),
      );
    }),
    form: new DataLoader<string, FormDocument | null>(async (ids) => {
      const rows = await (await mongo()).db.forms.findMany({
        filter: { _id: idsIn(ids) },
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => byId.get(id) ?? null);
    }),
    project: new DataLoader<string, ProjectDocument | null>(async (ids) => {
      const rows = await (await mongo()).db.projects.findMany({
        filter: { _id: idsIn(ids) },
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => byId.get(id) ?? null);
    }),
    // The forms a global field is linked in: drafts, or versions in force.
    usingField: new DataLoader<string, FormDocument[]>(async (ids) => {
      const { db } = await mongo();
      const versions = await db.formVersions.findMany({
        filter: { "definition.groups.fields.customFieldId": { $in: [...ids] } },
      });
      const forms = await db.forms.findMany({
        filter: {
          $or: [
            { "draft.groups.fields.customFieldId": { $in: [...ids] } },
            { publishedVersionId: { $in: versions.map((v) => v._id) } },
          ],
        },
        sort: { nameKey: 1 },
      });
      return ids.map((id) =>
        forms.filter((form) => {
          const inForce = versions.find((v) =>
            form.publishedVersionId?.equals(v._id),
          );
          return [form.draft, inForce?.definition].some((definition) =>
            definition?.groups.some((group) =>
              group.fields.some((field) => field.customFieldId === id),
            ),
          );
        }),
      );
    }),
    // A project's issue fields, which a link's mappings name.
    fields: new DataLoader<string, ProjectField[]>(async (ids) => {
      const rows = await fieldsOfProjects(
        await mongo(),
        ids.map((id) => toObjectId(id)),
      );
      return grouped(ids, rows, (row) => row.projectId.toHexString());
    }),
    // A form's automatic texts.
    automatic: new DataLoader<string, AutomaticText[]>(async (ids) => {
      const rows = await (await mongo()).db.formTranslations.findMany({
        filter: { formId: { $in: ids.map((id) => toObjectId(id)) } },
      });
      const byForm = new Map(rows.map((r) => [r.formId.toHexString(), r]));
      return ids.map((id) => byForm.get(id)?.entries ?? []);
    }),
    // Whether the month's translation cap is reached.
    capReached: new DataLoader<string, boolean>(async (months) => {
      const rows = await (await mongo()).db.translationUsage.findMany({
        filter: { _id: { $in: [...months] } },
      });
      const { monthlyCap } = translationSetup();
      return months.map((month) =>
        capReached(rows.find((row) => row._id === month) ?? null, monthlyCap),
      );
    }),
    version: new DataLoader<string, FormVersionDocument | null>(async (ids) => {
      const rows = await (await mongo()).db.formVersions.findMany({
        filter: { _id: { $in: ids.map((id) => toObjectId(id)) } },
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => byId.get(id) ?? null);
    }),
  };
}

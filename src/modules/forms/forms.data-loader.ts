import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import { grouped } from "../../core/shared/ids";
import type { FormsMongo } from "./forms.registry";
import type {
  AutomaticText,
  FormDocument,
  FormVersionDocument,
} from "./models";

export function formsLoaders(mongo: () => Promise<FormsMongo>) {
  return {
    // A project's forms, by name.
    byProject: new DataLoader<string, FormDocument[]>(async (ids) => {
      const rows = await (await mongo()).db.forms.findMany({
        filter: { projectId: { $in: ids.map((id) => toObjectId(id)) } },
        sort: { nameKey: 1 },
      });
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
    version: new DataLoader<string, FormVersionDocument | null>(async (ids) => {
      const rows = await (await mongo()).db.formVersions.findMany({
        filter: { _id: { $in: ids.map((id) => toObjectId(id)) } },
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => byId.get(id) ?? null);
    }),
  };
}

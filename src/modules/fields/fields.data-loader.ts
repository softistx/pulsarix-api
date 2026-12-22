import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import { grouped } from "../../core/shared/ids";
import type { CustomFieldDocument } from "./fields.model";
import type { FieldsMongo } from "./fields.service";

// Every custom field of each project asked, per request: one read for the
// projects of a page. `mongoOf` runs the read guard, once per batch.
export function fieldsLoaders(mongoOf: () => Promise<FieldsMongo>) {
  return {
    byProject: new DataLoader<string, CustomFieldDocument[]>(async (ids) => {
      const rows = await (await mongoOf()).db.customFields.findMany({
        filter: { projectId: { $in: ids.map((id) => toObjectId(id)) } },
      });
      return grouped(ids, rows, (row) => row.projectId.toHexString());
    }),
  };
}

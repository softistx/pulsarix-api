import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { DocumentTemplateVersionDocument } from "./documents.model";
import type { DocumentsMongo } from "./documents.mongo";

export function documentsLoaders(mongo: () => Promise<DocumentsMongo>) {
  return {
    version: new DataLoader<string, DocumentTemplateVersionDocument | null>(
      async (ids) => {
        const rows = await (await mongo()).db.documentTemplateVersions.findMany(
          {
            filter: { _id: { $in: ids.map((id) => toObjectId(id)) } },
          },
        );
        const byId = new Map(rows.map((row) => [row.id, row]));
        return ids.map((id) => byId.get(id) ?? null);
      },
    ),
  };
}

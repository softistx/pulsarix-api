import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import type { DocumentsMongo } from "./documents.mongo";
import type {
  DocumentEventDocument,
  DocumentTemplateVersionDocument,
} from "./models";

export function documentsLoaders(mongo: () => Promise<DocumentsMongo>) {
  return {
    // What happened to each sending, oldest first.
    events: new DataLoader<string, DocumentEventDocument[]>(async (ids) => {
      const rows = await (await mongo()).db.documentEvents.findMany({
        filter: { sendingId: { $in: ids.map((id) => toObjectId(id)) } },
        sort: { at: 1, _id: 1 },
      });
      return ids.map((id) =>
        rows.filter((row) => row.sendingId.toHexString() === id),
      );
    }),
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

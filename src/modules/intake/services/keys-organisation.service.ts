import type { ObjectId } from "mongodb";
import type { WidgetKeyDocument } from "../models";
import type { IntakeMongo, KeysCore } from "./keys.service";

// Every project's widget keys, oldest first, but for the projects the viewer
// does not see. Two reads.
export async function organisationKeys(
  core: KeysCore,
  mongo: IntakeMongo,
  organisationId: ObjectId,
): Promise<WidgetKeyDocument[]> {
  const keys = await core.db.widgetKeys.findMany({
    filter: { organisationId, kind: { $ne: "link" }, revokedAt: null },
    sort: { _id: 1 },
  });
  // Open to the whole organisation is the one visibility there is so far.
  const seen = await mongo.db.projects.findMany({
    filter: {
      _id: { $in: keys.map((key) => key.projectId) },
      visibility: "organisation",
    },
  });
  const ids = new Set(seen.map((project) => project.id));
  return keys.filter((key) => ids.has(key.projectId.toHexString()));
}

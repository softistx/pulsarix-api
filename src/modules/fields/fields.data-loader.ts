import { toObjectId } from "@softistx/mongo";
import DataLoader from "dataloader";
import { grouped } from "../../core/shared/ids";
import { type ProjectDocument, projectsByIds } from "../projects/public";
import type { ProjectField } from "./fields.model";
import { type FieldsMongo, fieldsOfProjects } from "./fields.reads";

// `mongoOf` runs the read guard, once per batch.
export function fieldsLoaders(mongoOf: () => Promise<FieldsMongo>) {
  return {
    // Every custom field of each project asked, own and global.
    byProject: new DataLoader<string, ProjectField[]>(async (ids) => {
      const rows = await fieldsOfProjects(
        await mongoOf(),
        ids.map((id) => toObjectId(id)),
      );
      return grouped(ids, rows, (row) => row.projectId.toHexString());
    }),
    // The projects using each global field asked, by name.
    usingProjects: new DataLoader<string, ProjectDocument[]>(async (ids) => {
      const mongo = await mongoOf();
      const uses = await mongo.db.customFieldUses.findMany({
        filter: { fieldId: { $in: ids.map((id) => toObjectId(id)) } },
      });
      const projects = await projectsByIds(
        mongo,
        uses.map((use) => use.projectId),
      );
      const byId = new Map(projects.map((p) => [p.id, p]));
      const rows = uses.flatMap((use) => {
        const project = byId.get(use.projectId.toHexString());
        return project ? [{ fieldId: use.fieldId, project }] : [];
      });
      return grouped(ids, rows, (row) => row.fieldId.toHexString()).map(
        (list) =>
          list
            .map((row) => row.project)
            .sort((a, b) => a.name.localeCompare(b.name)),
      );
    }),
  };
}

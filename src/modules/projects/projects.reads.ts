import type { ObjectId } from "mongodb";
import type { ProjectsMongo } from "./projects.usage";
import { LABELS_ORDER } from "./projects.utils";

// Each asks for the collection it uses only, so that the handle of any module
// that depends on projects fits.
export type ProjectReads = { db: Pick<ProjectsMongo["db"], "projects"> };
type StatusReads = { db: Pick<ProjectsMongo["db"], "statuses"> };

export function projectExists(mongo: ProjectReads, projectId: ObjectId) {
  return mongo.db.projects.exists({ _id: projectId });
}

export function statusesOfProject(mongo: StatusReads, projectId: ObjectId) {
  return mongo.db.statuses.findMany({ filter: { projectId } });
}

type LabelReads = { db: Pick<ProjectsMongo["db"], "labels"> };

// By name, as the label lists show them; an id that names no label is left out.
export function labelsByIds(mongo: LabelReads, ids: ObjectId[]) {
  return mongo.db.labels.findMany({
    filter: { _id: { $in: ids } },
    ...LABELS_ORDER,
  });
}

export function projectsByIds(mongo: ProjectReads, ids: ObjectId[]) {
  return mongo.db.projects.findMany({ filter: { _id: { $in: ids } } });
}

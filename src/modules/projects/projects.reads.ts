import type { ObjectId } from "mongodb";
import type { ProjectsMongo } from "./projects.usage";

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

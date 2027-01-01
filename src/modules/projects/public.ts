// What other modules may import from projects.

export { isProjectArchived } from "./projects.archived";
export {
  projectArchived,
  projectNotFound,
  projectWrongProject,
} from "./projects.errors";
export { lockProject, lockWritableProject } from "./projects.lock";
export type {
  IssueTemplateDocument,
  LabelDocument,
  ProjectDocument,
  PublicState,
  StatusCategory,
  StatusDocument,
  TemplateType,
} from "./projects.model";
export {
  colour,
  defaultPublicState,
  publicState,
  publicStateOfStatus,
  templateType,
} from "./projects.model";
export {
  labelsByIds,
  type ProjectReads,
  projectExists,
  projectsByIds,
  statusesOfProject,
} from "./projects.reads";
export {
  type KeyChange,
  type LabelRemoval,
  registerKeyChange,
  registerLabelRemoval,
  registerSprintsOffCheck,
  registerStatusRemoval,
  registerStatusUsage,
  type SprintsOffCheck,
  type StatusRemoval,
  type StatusUsage,
} from "./projects.usage";
export { ProjectsService } from "./services";

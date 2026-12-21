// What other modules may import from projects.

export { isProjectArchived } from "./projects.archived";
export { projectNotFound } from "./projects.errors";
export { lockProject } from "./projects.lock";
export type {
  IssueTemplateDocument,
  LabelDocument,
  ProjectDocument,
  PublicState,
  StatusCategory,
  StatusDocument,
} from "./projects.model";
export {
  defaultPublicState,
  publicState,
  publicStateOfStatus,
} from "./projects.model";
export {
  type KeyChange,
  type LabelRemoval,
  registerKeyChange,
  registerLabelRemoval,
  registerSprintsOffCheck,
  registerStatusUsage,
  type SprintsOffCheck,
  type StatusUsage,
} from "./projects.usage";

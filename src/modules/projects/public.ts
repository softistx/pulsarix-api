// What other modules may import from projects.

export { isProjectArchived } from "./projects.archived";
export { projectNotFound, projectWrongProject } from "./projects.errors";
export { lockProject } from "./projects.lock";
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
  type KeyChange,
  type LabelRemoval,
  registerKeyChange,
  registerLabelRemoval,
  registerSprintsOffCheck,
  registerStatusUsage,
  type SprintsOffCheck,
  type StatusUsage,
} from "./projects.usage";
export { ProjectsService } from "./services";

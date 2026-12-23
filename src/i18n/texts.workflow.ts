// The words of the `condition` param of `workflow.errors.condition-failed`.
const conditionsEn = {
  "workflow.condition.requiredField": '"{field}" must be filled in',
  "workflow.condition.childrenDone":
    "every sub-issue must be done or cancelled",
  "workflow.condition.role": "only these roles may do it: {roles}",
  "workflow.field.assigneeId": "assignee",
  "workflow.field.dueDate": "due date",
  "workflow.field.startDate": "start date",
  "workflow.field.priority": "priority",
  "workflow.field.points": "points",
  "workflow.field.description": "description",
  "workflow.field.labelIds": "labels",
  "workflow.role.owner": "owner",
  "workflow.role.admin": "admin",
  "workflow.role.member": "member",
  "workflow.role.viewer": "viewer",
};

const conditionsFr: Record<keyof typeof conditionsEn, string> = {
  "workflow.condition.requiredField":
    "le champ « {field} » doit être renseigné",
  "workflow.condition.childrenDone":
    "tous les sous-tickets doivent être terminés ou annulés",
  "workflow.condition.role": "seuls ces rôles le peuvent : {roles}",
  "workflow.field.assigneeId": "responsable",
  "workflow.field.dueDate": "échéance",
  "workflow.field.startDate": "date de début",
  "workflow.field.priority": "priorité",
  "workflow.field.points": "points",
  "workflow.field.description": "description",
  "workflow.field.labelIds": "étiquettes",
  "workflow.role.owner": "propriétaire",
  "workflow.role.admin": "administrateur",
  "workflow.role.member": "membre",
  "workflow.role.viewer": "lecteur",
};

export const conditionTexts = { en: conditionsEn, fr: conditionsFr };

// The text of the workflow module's error codes, in each language; merged into
// `texts` by `texts.ts`.
export const workflowTexts: Record<"en" | "fr", Record<string, string>> = {
  en: {
    "workflow.errors.invalid": "This workflow is invalid.",
    "workflow.errors.stale-version":
      "Someone else changed this workflow. Reload it, then try again.",
    "workflow.errors.status-not-in-workflow":
      'The status "{status}" is not part of this workflow.',
    "workflow.errors.transition-not-allowed":
      'The workflow does not allow moving from "{from}" to "{to}".',
    "workflow.errors.condition-failed":
      'The issue cannot move to "{to}": {condition}.',
  },
  fr: {
    "workflow.errors.invalid": "Ce workflow est invalide.",
    "workflow.errors.stale-version":
      "Quelqu'un d'autre a modifié ce workflow. Rechargez-le, puis réessayez.",
    "workflow.errors.status-not-in-workflow":
      'Le statut "{status}" ne fait pas partie de ce workflow.',
    "workflow.errors.transition-not-allowed":
      'Le workflow ne permet pas de passer de "{from}" à "{to}".',
    "workflow.errors.condition-failed":
      "Le ticket ne peut pas passer à « {to} » : {condition}.",
  },
};

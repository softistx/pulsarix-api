import type { Role } from "../core/access";

// The `condition` param of `workflow.errors.condition-failed`.
interface ConditionTexts {
  requiredField: (field: string) => string;
  childrenDone: string;
  role: (roles: string) => string;
  fields: Record<string, string>;
  roles: Record<Role, string>;
}

export const conditionTexts: { en: ConditionTexts; fr: ConditionTexts } = {
  en: {
    requiredField: (field) => `"${field}" must be filled in`,
    childrenDone: "every sub-issue must be done or cancelled",
    role: (roles) => `only these roles may do it: ${roles}`,
    fields: {
      assigneeId: "assignee",
      dueDate: "due date",
      startDate: "start date",
      priority: "priority",
      points: "points",
      description: "description",
      labelIds: "labels",
    },
    roles: {
      owner: "owner",
      admin: "admin",
      member: "member",
      viewer: "viewer",
    },
  },
  fr: {
    requiredField: (field) => `le champ « ${field} » doit être renseigné`,
    childrenDone: "tous les sous-tickets doivent être terminés ou annulés",
    role: (roles) => `seuls ces rôles le peuvent : ${roles}`,
    fields: {
      assigneeId: "responsable",
      dueDate: "échéance",
      startDate: "date de début",
      priority: "priorité",
      points: "points",
      description: "description",
      labelIds: "étiquettes",
    },
    roles: {
      owner: "propriétaire",
      admin: "administrateur",
      member: "membre",
      viewer: "lecteur",
    },
  },
};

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

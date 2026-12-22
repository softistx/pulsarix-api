import type { Locale } from "./locale";

// The text of the workflow module's error codes, in each language; merged into
// `texts` by `texts.ts`.
export const workflowTexts: Record<Locale, Record<string, string>> = {
  en: {
    "workflow.errors.invalid": "This workflow is invalid.",
    "workflow.errors.stale-version":
      "Someone else changed this workflow. Reload it, then try again.",
    "workflow.errors.status-not-in-workflow":
      'The status "{status}" is not part of this workflow.',
    "workflow.errors.transition-not-allowed":
      'The workflow does not allow moving from "{from}" to "{to}".',
  },
  fr: {
    "workflow.errors.invalid": "Ce workflow est invalide.",
    "workflow.errors.stale-version":
      "Quelqu'un d'autre a modifié ce workflow. Rechargez-le, puis réessayez.",
    "workflow.errors.status-not-in-workflow":
      'Le statut "{status}" ne fait pas partie de ce workflow.',
    "workflow.errors.transition-not-allowed":
      'Le workflow ne permet pas de passer de "{from}" à "{to}".',
  },
};

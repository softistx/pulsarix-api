import type { Locale } from "./locale";

// The text of the issues module's error codes, in each language; merged into
// `texts` by `texts.ts`.
export const issuesTexts: Record<Locale, Record<string, string>> = {
  en: {
    "issues.errors.not-found": "This issue does not exist.",
    "issues.errors.parent-cycle":
      "An issue cannot be its own parent, nor the parent of one of its parents.",
    "issues.errors.wrong-project": "This issue belongs to another project.",
    "issues.errors.bad-placement":
      "The issues named as neighbours must be in that status, in order.",
    "issues.errors.parent-not-allowed": "An epic cannot have a parent.",
    "issues.errors.parent-type-invalid":
      "This parent does not fit: a story, task or bug can only sit under an epic, and a sub-task only under a story, task or bug.",
    "issues.errors.parent-required":
      "A sub-task needs a parent: a story, a task or a bug.",
    "issues.errors.type-breaks-children":
      "This type would break the link with the issue's child issues. Move or detach them first.",
    "issues.errors.points-off-scale":
      "Story points must be 1, 2, 3, 5, 8, 13 or 21.",
    "issues.errors.points-not-allowed":
      "Only a story, a task or a bug carries story points.",
    "issues.errors.link-self": "An issue cannot be linked to itself.",
    "issues.errors.link-exists": "These issues are already linked this way.",
    "issues.errors.link-not-found": "This link does not exist.",
    "issues.errors.project-archived":
      "This project is archived: it can no longer be changed. Unarchive it first.",
    "issues.errors.stale-version":
      "Someone else changed this issue's text meanwhile. Reload it, then try again.",
  },
  fr: {
    "issues.errors.not-found": "Ce ticket n'existe pas.",
    "issues.errors.parent-cycle":
      "Un ticket ne peut pas être son propre parent, ni le parent d'un de ses parents.",
    "issues.errors.wrong-project": "Ce ticket appartient à un autre projet.",
    "issues.errors.bad-placement":
      "Les tickets voisins doivent être dans ce statut, dans l'ordre.",
    "issues.errors.parent-not-allowed": "Une epic ne peut pas avoir de parent.",
    "issues.errors.parent-type-invalid":
      "Ce parent ne convient pas : une story, une tâche ou un bug ne peut dépendre que d'une epic, et une sous-tâche que d'une story, d'une tâche ou d'un bug.",
    "issues.errors.parent-required":
      "Une sous-tâche a besoin d'un parent : une story, une tâche ou un bug.",
    "issues.errors.type-breaks-children":
      "Ce type casserait le lien avec les tickets enfants. Déplacez-les ou détachez-les d'abord.",
    "issues.errors.points-off-scale":
      "Les points doivent valoir 1, 2, 3, 5, 8, 13 ou 21.",
    "issues.errors.points-not-allowed":
      "Seule une story, une tâche ou un bug porte des points.",
    "issues.errors.link-self": "Un ticket ne peut pas être lié à lui-même.",
    "issues.errors.link-exists": "Ces tickets sont déjà liés de cette façon.",
    "issues.errors.link-not-found": "Ce lien n'existe pas.",
    "issues.errors.project-archived":
      "Ce projet est archivé : il ne peut plus être modifié. Désarchivez-le d'abord.",
    "issues.errors.stale-version":
      "Quelqu'un d'autre a modifié le texte de ce ticket entre-temps. Rechargez-le, puis réessayez.",
  },
};

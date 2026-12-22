import type { Locale } from "./locale";

// The text of the projects module's error codes, in each language; merged into
// `texts` by `texts.ts`.
export const projectsTexts: Record<Locale, Record<string, string>> = {
  en: {
    "projects.errors.not-found": "This project does not exist.",
    "projects.errors.key-taken":
      'The key "{key}" is already used by a project.',
    "projects.errors.key-reserved":
      'The key "{key}" belonged to another project, whose old links still use it.',
    "projects.errors.status-not-found": "This status does not exist.",
    "projects.errors.status-name-taken":
      'This project already has a status named "{name}".',
    "projects.errors.status-in-use":
      "Issues still use this status. Move them to another status first.",
    "projects.errors.label-not-found": "This label does not exist.",
    "projects.errors.wrong-project":
      "This status, label or field belongs to another project.",
    "projects.errors.label-name-taken":
      'This project already has a label named "{name}".',
  },
  fr: {
    "projects.errors.not-found": "Ce projet n'existe pas.",
    "projects.errors.key-taken":
      'La clé "{key}" est déjà utilisée par un projet.',
    "projects.errors.key-reserved":
      'La clé "{key}" appartenait à un autre projet, dont les anciens liens l\'utilisent encore.',
    "projects.errors.status-not-found": "Ce statut n'existe pas.",
    "projects.errors.status-name-taken":
      'Ce projet a déjà un statut nommé "{name}".',
    "projects.errors.status-in-use":
      "Des tickets utilisent encore ce statut. Déplacez-les d'abord vers un autre statut.",
    "projects.errors.label-not-found": "Ce libellé n'existe pas.",
    "projects.errors.wrong-project":
      "Ce statut, ce libellé ou ce champ appartient à un autre projet.",
    "projects.errors.label-name-taken":
      'Ce projet a déjà un libellé nommé "{name}".',
  },
};

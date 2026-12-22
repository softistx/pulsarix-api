import type { Locale } from "./locale";

// The text of the custom fields module's error codes, in each language; merged
// into `texts` by `texts.ts`.
export const fieldsTexts: Record<Locale, Record<string, string>> = {
  en: {
    "fields.errors.not-found": "This custom field does not exist.",
    "fields.errors.name-taken":
      'This project already has a field named "{name}".',
    "fields.errors.too-many":
      "{of, select, options {A field has at most {max} options.} other {A project has at most {max} active fields.}}",
    "fields.errors.option-not-found": "This option does not exist.",
    "fields.errors.archived": "This field is archived. Restore it first.",
  },
  fr: {
    "fields.errors.not-found": "Ce champ personnalisé n'existe pas.",
    "fields.errors.name-taken": 'Ce projet a déjà un champ nommé "{name}".',
    "fields.errors.too-many":
      "{of, select, options {Un champ a au plus {max} options.} other {Un projet a au plus {max} champs actifs.}}",
    "fields.errors.option-not-found": "Cette option n'existe pas.",
    "fields.errors.archived": "Ce champ est archivé. Restaurez-le d'abord.",
  },
};

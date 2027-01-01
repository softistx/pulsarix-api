// The text of the custom fields module's error codes, in each language; merged
// into `texts` by `texts.ts`.
export const fieldsTexts: Record<"en" | "fr", Record<string, string>> = {
  en: {
    "fields.errors.not-found": "This custom field does not exist.",
    "fields.errors.name-taken":
      '{of, select, organisation {The organisation already has a global field named "{name}".} other {This project already has a field named "{name}".}}',
    "fields.errors.too-many":
      "{of, select, options {A field has at most {max} options.} global {An organisation has at most {max} active global fields.} other {A project has at most {max} active fields.}}",
    "fields.errors.option-not-found": "This option does not exist.",
    "fields.errors.archived": "This field is archived. Restore it first.",
    "fields.errors.value-invalid": "This value does not fit the field.",
    "fields.errors.type-not-allowed":
      "This field does not apply to this type of issue.",
    "fields.errors.person-not-member":
      "This person is not a member of the organisation.",
    "fields.errors.global":
      "This field is shared by the organisation: change it in the organisation's custom fields.",
  },
  fr: {
    "fields.errors.not-found": "Ce champ personnalisé n'existe pas.",
    "fields.errors.name-taken":
      '{of, select, organisation {L’organisation a déjà un champ global nommé "{name}".} other {Ce projet a déjà un champ nommé "{name}".}}',
    "fields.errors.too-many":
      "{of, select, options {Un champ a au plus {max} options.} global {Une organisation a au plus {max} champs globaux actifs.} other {Un projet a au plus {max} champs actifs.}}",
    "fields.errors.option-not-found": "Cette option n'existe pas.",
    "fields.errors.archived": "Ce champ est archivé. Restaurez-le d'abord.",
    "fields.errors.value-invalid": "Cette valeur ne convient pas au champ.",
    "fields.errors.type-not-allowed":
      "Ce champ ne s'applique pas à ce type de ticket.",
    "fields.errors.person-not-member":
      "Cette personne n'est pas membre de l'organisation.",
    "fields.errors.global":
      "Ce champ est partagé par l'organisation : modifiez-le dans les champs personnalisés de l'organisation.",
  },
};

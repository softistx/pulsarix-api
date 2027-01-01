// The text of the forms module's error codes, in each language; merged into
// `texts` by `texts.ts`.
export const formsTexts: Record<"en" | "fr", Record<string, string>> = {
  en: {
    "forms.errors.not-found": "This form does not exist.",
    "forms.errors.name-taken":
      'Your organisation already has a form named "{name}".',
    "forms.errors.too-many": "An organisation has at most {max} forms.",
    "forms.errors.stale-version":
      "Someone else changed this form. Reload it, then try again.",
    "forms.errors.in-use":
      "A widget key lists this form. Take it off the key first.",
    "forms.errors.not-published": "This form has not been published yet.",
    "forms.errors.archived": "This form is archived. Restore it first.",
    "forms.errors.has-requests":
      "Requests were sent with this form. Archive it instead.",
    "forms.errors.too-many-links": "A project has at most {max} forms.",
    "forms.errors.not-linked": "This project does not offer this form.",
    "forms.errors.invalid-mapping":
      "This question cannot fill that project field.",
    "forms.errors.project-archived":
      "This project is archived. Restore it first.",
    "forms.errors.duplicate": "This is already used elsewhere in the form.",
    "forms.errors.title-field": "A form needs its title field.",
    "forms.errors.not-limitable":
      "This field is shown for every request type: it cannot be limited.",
    "forms.errors.host-key-required":
      "A hidden field needs a key for the host page to fill it.",
    "forms.errors.type-field-required":
      "Limiting by request type needs a visible request type field.",
    "forms.errors.condition-broken":
      "This condition names a question or option it cannot use. Fix it first.",
    "forms.errors.condition-operator":
      "This comparison does not fit that question.",
    "forms.errors.condition-block": "A condition cannot read a block.",
    "forms.errors.code-reserved": "This code is reserved.",
    "forms.errors.linked-not-found": "This global field does not exist.",
    "forms.errors.linked-person": "A person field cannot be in a form.",
    "forms.errors.linked-archived": "This global field is archived.",
    "forms.errors.main-language": "The form's main language cannot be removed.",
    "forms.errors.language-has-texts":
      "The form has texts written in {language}. Remove them first.",
    "forms.errors.language-not-listed":
      "The form is not translated into this language.",
    "forms.errors.no-proposal": "There is no new proposal for this text.",
    "forms.errors.translation-unavailable":
      "Automatic translation is not available.",
    "forms.errors.translation-cap-reached":
      "The monthly translation limit is reached. It opens again next month.",
  },
  fr: {
    "forms.errors.not-found": "Ce formulaire n'existe pas.",
    "forms.errors.name-taken":
      "Votre organisation a déjà un formulaire nommé « {name} ».",
    "forms.errors.too-many": "Une organisation a au plus {max} formulaires.",
    "forms.errors.stale-version":
      "Quelqu'un d'autre a modifié ce formulaire. Rechargez-le, puis réessayez.",
    "forms.errors.in-use":
      "Une clé de widget liste ce formulaire. Retirez-le d'abord de la clé.",
    "forms.errors.not-published": "Ce formulaire n'a pas encore été publié.",
    "forms.errors.archived": "Ce formulaire est archivé. Restaurez-le d'abord.",
    "forms.errors.has-requests":
      "Des demandes ont été envoyées avec ce formulaire. Archivez-le plutôt.",
    "forms.errors.too-many-links": "Un projet a au plus {max} formulaires.",
    "forms.errors.not-linked": "Ce projet ne propose pas ce formulaire.",
    "forms.errors.invalid-mapping":
      "Cette question ne peut pas remplir ce champ du projet.",
    "forms.errors.project-archived":
      "Ce projet est archivé. Restaurez-le d'abord.",
    "forms.errors.duplicate": "Déjà utilisé ailleurs dans le formulaire.",
    "forms.errors.title-field": "Un formulaire a besoin de son champ titre.",
    "forms.errors.not-limitable":
      "Ce champ s'affiche pour tous les types de demande : il ne peut pas être limité.",
    "forms.errors.host-key-required":
      "Un champ caché a besoin d'une clé pour que la page hôte le remplisse.",
    "forms.errors.type-field-required":
      "Limiter par type de demande exige un champ « type de demande » visible.",
    "forms.errors.condition-broken":
      "Cette condition vise une question ou une option inutilisable. Corrigez-la d'abord.",
    "forms.errors.condition-operator":
      "Cette comparaison ne convient pas à cette question.",
    "forms.errors.condition-block":
      "Une condition ne peut pas porter sur un bloc.",
    "forms.errors.code-reserved": "Ce code est réservé.",
    "forms.errors.linked-not-found": "Ce champ global n'existe pas.",
    "forms.errors.linked-person":
      "Un champ de type personne ne peut pas figurer dans un formulaire.",
    "forms.errors.linked-archived": "Ce champ global est archivé.",
    "forms.errors.main-language":
      "La langue principale du formulaire ne peut pas être retirée.",
    "forms.errors.language-has-texts":
      "Le formulaire a des textes rédigés en {language}. Retirez-les d'abord.",
    "forms.errors.language-not-listed":
      "Le formulaire n'est pas traduit dans cette langue.",
    "forms.errors.no-proposal":
      "Il n'y a pas de nouvelle proposition pour ce texte.",
    "forms.errors.translation-unavailable":
      "La traduction automatique n'est pas disponible.",
    "forms.errors.translation-cap-reached":
      "La limite mensuelle de traduction est atteinte. Elle se rouvre le mois prochain.",
  },
};

import { automationsTexts } from "./texts.automations";
import { fieldsTexts } from "./texts.fields";
import { formsTexts } from "./texts.forms";
import { glossaryTexts } from "./texts.glossary";
import { intakeTexts } from "./texts.intake";
import { issuesTexts } from "./texts.issues";
import { noticesTexts } from "./texts.notices";
import { platformTexts } from "./texts.platform";
import { projectsTexts } from "./texts.projects";
import { sprintsTexts } from "./texts.sprints";
import { timeTrackingTexts } from "./texts.time-tracking";
import { workflowTexts } from "./texts.workflow";

// The text of every error code in each language (ICU messages, interpolating
// the `params` of the refusal). English is the default, French is offered
// (plan Q14). `src/i18n/texts.spec.ts` fails when a declared code lacks one.
export const texts: Record<string, Record<string, string>> = {
  en: {
    ...intakeTexts.en,
    ...noticesTexts.en,
    ...projectsTexts.en,
    ...issuesTexts.en,
    ...fieldsTexts.en,
    ...formsTexts.en,
    ...glossaryTexts.en,
    ...automationsTexts.en,
    ...sprintsTexts.en,
    ...platformTexts.en,
    ...workflowTexts.en,
    ...timeTrackingTexts.en,
    "auth.errors.client-header-required":
      "The {header} header is required on every request.",
    "auth.errors.unauthenticated": "Sign in to continue.",
    "auth.errors.forbidden": "You are not allowed to do this.",
    "auth.errors.unavailable":
      "The service is temporarily unavailable. Try again shortly.",
    "auth.errors.invalid-credentials": "The e-mail or the password is wrong.",
    "auth.errors.invalid-token": "This link or code is invalid or has expired.",
    "auth.errors.too-many-attempts":
      "Too many attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
    "auth.errors.exhausted":
      "The request kept colliding with others. Try again.",
    "auth.errors.step-up-required":
      "Confirm it is you to continue: ask for a confirmation code.",
    "auth.errors.invalid-code":
      "The code is wrong, or it has expired or been used already.",
    "auth.errors.second-factor-active":
      "A second factor is already active. Disable it first.",
    "auth.errors.second-factor-not-enrolled":
      "No second factor is being set up. Start again.",
    "auth.errors.email-unverified":
      "Confirm your e-mail address before setting up a second factor: sign in with the link sent to you.",
    "auth.errors.second-factor-required":
      "This organisation requires a second factor. Set one up to continue.",
    "tenancy.errors.organization-required":
      "Name the organisation in the {header} header.",
    "tenancy.errors.unknown-organization": "This organisation does not exist.",
    "tenancy.errors.organization-suspended":
      "This organisation is suspended: nothing can be changed.",
    "tenancy.errors.slug-taken": 'The address "{slug}" is already taken.',
    "validation.errors.invalid-input": "Some fields are invalid.",
    "languages.errors.unshipped": "The language {language} is not available.",
    "validation.errors.required": "This field is required.",
    "validation.errors.invalid": "This value is invalid.",
    "validation.errors.too-short":
      "At least {min, plural, one {# character} other {# characters}} are needed.",
    "validation.errors.too-long":
      "At most {max, plural, one {# character} other {# characters}} are allowed.",
    "validation.errors.out-of-range": "This value is out of range.",
    "time.errors.not-linked":
      "This organisation is not linked to chronix: an admin links it first.",
    "time.errors.invalid-key": "chronix refused this link key.",
    "time.errors.unavailable":
      "Time tracking is unavailable right now. Try again in a moment.",
    "time.errors.forbidden":
      "You may not track time in the linked chronix organisation.",
    "time.errors.email-unverified":
      "Your e-mail address is not verified, so time tracking is unavailable. Verify it first, for example by resetting your password.",
    "time.errors.key-mismatch":
      "This chronix key was not made for this organisation of Pulsarix. Create a link key for it in chronix.",
    "time.errors.project-not-mapped":
      "This issue's project is not mapped to a chronix project yet.",
    "time.errors.period-locked": "This date is in a locked chronix period.",
    "time.errors.pulsarix-project-archived":
      "This issue's project is archived: no timer can start and no time can be logged on it.",
    "time.errors.project-archived":
      "The chronix project of this issue's project is archived.",
    "time.errors.project-mapped":
      "This chronix project is already mapped to another project.",
    "time.errors.archived":
      "The project or task of this entry was archived in chronix.",
    "time.errors.catalogue-project-not-found":
      "This chronix project does not exist.",
    "time.errors.rate-limited":
      "Too many time entries: try again in {retryAfter} seconds.",
    "time.errors.wrong-project": "This issue belongs to another project.",
    "comments.errors.not-found": "This comment does not exist.",
    "comments.errors.wrong-project": "This issue belongs to another project.",
    "comments.errors.not-yours":
      "Only the author or an admin can change this comment.",
    "comments.errors.public-author-only":
      "Only the author can make a comment public or private.",
    "comments.errors.mention-not-member":
      "A mention names someone who is not a member of this organisation.",
    "attachments.errors.not-found": "This attachment does not exist.",
    "attachments.errors.wrong-project":
      "This attachment belongs to another project.",
    "attachments.errors.too-many":
      "No more than {max} files can be attached here.",
    "attachments.errors.too-large":
      "{reason, select, pixels {This picture is too large: at most {max} megapixels.} other {This file is too large: at most {max} MB.}}",
    "attachments.errors.unsupported-type":
      "Only JPEG, PNG and WebP pictures and PDF files can be attached.",
    "attachments.errors.undecodable": "This file is empty or cannot be read.",
    "attachments.errors.too-small":
      "This picture is too small: its shortest side must be at least {min} pixels.",
    "attachments.errors.unavailable":
      "File storage is temporarily unavailable. Try again shortly.",
    "organisations.errors.too-many":
      "An account can own at most {max, plural, one {# organisation} other {# organisations}}.",
    "organisations.errors.logo-and-icon":
      "Choose either an image or a symbol, not both.",
    "organisations.errors.logo-not-found": "This logo does not exist.",
    "organisations.errors.logo-too-large":
      "The image is too large: 1 MB at most.",
    "organisations.errors.logo-unsupported-type":
      "Choose a PNG, JPEG or WebP image.",
    "organisations.errors.logo-unavailable":
      "File storage is temporarily unavailable. Try again shortly.",
    "members.errors.not-found": "This member does not exist.",
    "members.errors.last-owner":
      "An organisation keeps at least one owner. Name another owner first.",
    "members.errors.owner-required":
      "Only an owner can grant, change or remove the owner role.",
    "invitations.errors.invalid":
      "This invitation is invalid, has expired or has been used.",
    "invitations.errors.not-found": "This invitation does not exist.",
    "invitations.errors.not-pending":
      "This invitation was already accepted or revoked.",
    "invitations.errors.already-member":
      "You are already a member of this organisation.",
    "invitations.errors.address-already-member":
      "This address already belongs to a member of the organisation.",
  },
  fr: {
    ...intakeTexts.fr,
    ...noticesTexts.fr,
    ...projectsTexts.fr,
    ...issuesTexts.fr,
    ...fieldsTexts.fr,
    ...formsTexts.fr,
    ...glossaryTexts.fr,
    ...automationsTexts.fr,
    ...sprintsTexts.fr,
    ...platformTexts.fr,
    ...workflowTexts.fr,
    ...timeTrackingTexts.fr,
    "auth.errors.client-header-required":
      "L'en-tête {header} est obligatoire sur chaque requête.",
    "auth.errors.unauthenticated": "Connectez-vous pour continuer.",
    "auth.errors.forbidden": "Vous n'avez pas le droit de faire cela.",
    "auth.errors.unavailable":
      "Le service est momentanément indisponible. Réessayez dans un instant.",
    "auth.errors.invalid-credentials":
      "L'e-mail ou le mot de passe est incorrect.",
    "auth.errors.invalid-token": "Ce lien ou ce code est invalide ou a expiré.",
    "auth.errors.too-many-attempts":
      "Trop de tentatives. Réessayez dans {minutes, plural, one {# minute} other {# minutes}}.",
    "auth.errors.exhausted":
      "La requête est entrée en collision avec d'autres. Réessayez.",
    "auth.errors.step-up-required":
      "Confirmez votre identité pour continuer : demandez un code de confirmation.",
    "auth.errors.invalid-code":
      "Le code est incorrect, expiré ou déjà utilisé.",
    "auth.errors.second-factor-active":
      "Un second facteur est déjà actif. Désactivez-le d'abord.",
    "auth.errors.second-factor-not-enrolled":
      "Aucun second facteur n'est en cours de configuration. Recommencez.",
    "auth.errors.email-unverified":
      "Confirmez votre adresse e-mail avant de configurer un second facteur : connectez-vous avec le lien qui vous a été envoyé.",
    "auth.errors.second-factor-required":
      "Cette organisation exige un second facteur. Configurez-en un pour continuer.",
    "tenancy.errors.organization-required":
      "Indiquez l'organisation dans l'en-tête {header}.",
    "tenancy.errors.unknown-organization": "Cette organisation n'existe pas.",
    "tenancy.errors.organization-suspended":
      "Cette organisation est suspendue : rien ne peut être modifié.",
    "tenancy.errors.slug-taken": "L'adresse « {slug} » est déjà prise.",
    "validation.errors.invalid-input": "Certains champs sont invalides.",
    "languages.errors.unshipped": "La langue {language} n'est pas disponible.",
    "validation.errors.required": "Ce champ est obligatoire.",
    "validation.errors.invalid": "Cette valeur est invalide.",
    "validation.errors.too-short":
      "Il faut au moins {min, plural, one {# caractère} other {# caractères}}.",
    "validation.errors.too-long":
      "{max, plural, one {# caractère} other {# caractères}} au maximum.",
    "validation.errors.out-of-range": "Cette valeur est hors limites.",
    "time.errors.not-linked":
      "Cette organisation n'est pas reliée à chronix : un administrateur doit d'abord la relier.",
    "time.errors.invalid-key": "chronix a refusé cette clé de liaison.",
    "time.errors.unavailable":
      "Le suivi du temps est indisponible pour le moment. Réessayez dans un instant.",
    "time.errors.forbidden":
      "Vous ne pouvez pas saisir de temps dans l'organisation chronix reliée.",
    "time.errors.email-unverified":
      "Votre adresse e-mail n'est pas vérifiée : le suivi du temps est indisponible. Vérifiez-la d'abord, par exemple en réinitialisant votre mot de passe.",
    "time.errors.key-mismatch":
      "Cette clé chronix n'a pas été créée pour cette organisation de Pulsarix. Créez-en une pour elle dans chronix.",
    "time.errors.project-not-mapped":
      "Le projet de ce ticket n'est pas encore associé à un projet chronix.",
    "time.errors.period-locked":
      "Cette date appartient à une période chronix verrouillée.",
    "time.errors.pulsarix-project-archived":
      "Le projet de ce ticket est archivé : aucun minuteur ne peut démarrer et aucun temps ne peut y être saisi.",
    "time.errors.project-archived":
      "Le projet chronix associé au projet de ce ticket est archivé.",
    "time.errors.project-mapped":
      "Ce projet chronix est déjà associé à un autre projet.",
    "time.errors.archived":
      "Le projet ou la tâche de cette saisie a été archivé dans chronix.",
    "time.errors.catalogue-project-not-found":
      "Ce projet chronix n'existe pas.",
    "time.errors.rate-limited":
      "Trop de saisies de temps : réessayez dans {retryAfter} secondes.",
    "time.errors.wrong-project": "Ce ticket appartient à un autre projet.",
    "comments.errors.not-found": "Ce commentaire n'existe pas.",
    "comments.errors.wrong-project": "Ce ticket appartient à un autre projet.",
    "comments.errors.not-yours":
      "Seul l'auteur ou un administrateur peut modifier ce commentaire.",
    "comments.errors.public-author-only":
      "Seul l'auteur peut rendre un commentaire public ou privé.",
    "comments.errors.mention-not-member":
      "Une mention désigne quelqu'un qui n'est pas membre de cette organisation.",
    "attachments.errors.not-found": "Cette pièce jointe n'existe pas.",
    "attachments.errors.wrong-project":
      "Cette pièce jointe appartient à un autre projet.",
    "attachments.errors.too-many":
      "On ne peut pas joindre plus de {max} fichiers ici.",
    "attachments.errors.too-large":
      "{reason, select, pixels {Cette image est trop grande : {max} mégapixels au plus.} other {Ce fichier est trop volumineux : {max} Mo au plus.}}",
    "attachments.errors.unsupported-type":
      "Seuls les images JPEG, PNG et WebP et les fichiers PDF peuvent être joints.",
    "attachments.errors.undecodable": "Ce fichier est vide ou illisible.",
    "attachments.errors.too-small":
      "Cette image est trop petite : son plus petit côté doit faire au moins {min} pixels.",
    "attachments.errors.unavailable":
      "Le stockage des fichiers est momentanément indisponible. Réessayez dans un instant.",
    "organisations.errors.too-many":
      "Un compte peut posséder au plus {max, plural, one {# organisation} other {# organisations}}.",
    "organisations.errors.logo-and-icon":
      "Choisissez une image ou un symbole, pas les deux.",
    "organisations.errors.logo-not-found": "Ce logo n'existe pas.",
    "organisations.errors.logo-too-large":
      "L'image est trop lourde : 1 Mo au maximum.",
    "organisations.errors.logo-unsupported-type":
      "Choisissez une image PNG, JPEG ou WebP.",
    "organisations.errors.logo-unavailable":
      "Le stockage des fichiers est momentanément indisponible. Réessayez dans un instant.",
    "members.errors.not-found": "Ce membre n'existe pas.",
    "members.errors.last-owner":
      "Une organisation garde au moins un propriétaire. Nommez d'abord un autre propriétaire.",
    "members.errors.owner-required":
      "Seul un propriétaire peut attribuer, changer ou retirer le rôle de propriétaire.",
    "invitations.errors.invalid":
      "Cette invitation est invalide, expirée ou déjà utilisée.",
    "invitations.errors.not-found": "Cette invitation n'existe pas.",
    "invitations.errors.not-pending":
      "Cette invitation a déjà été acceptée ou révoquée.",
    "invitations.errors.already-member":
      "Vous êtes déjà membre de cette organisation.",
    "invitations.errors.address-already-member":
      "Cette adresse appartient déjà à un membre de l'organisation.",
  },
};

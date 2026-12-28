// The operators' console: its error codes and its invitation mail, in each
// language; merged into `texts` by `texts.ts`.
export const platformTexts: Record<"en" | "fr", Record<string, string>> = {
  en: {
    "platform.errors.not-found": "This does not exist.",
    "platform.errors.forbidden": "Your operator role does not allow this.",
    "platform.errors.already-operator": "This person is already an operator.",
    "platform.errors.last-owner": "The platform must keep an owner.",
    "platform.errors.account-not-found": "No account has this address.",
    "platform.errors.account-disabled": "This account is deactivated.",
    "platform.errors.email-invalid": "This e-mail address is not valid.",
    "platform.errors.role-invalid": "This role does not exist.",
    "platform.errors.email-not-verified":
      "Verify your e-mail address before accepting.",
    "platform.errors.email-mismatch":
      "This invitation was sent to another address.",
    "platform.errors.invitation-invalid": "This invitation is no longer valid.",
    "platform.errors.invitation-not-pending":
      "This invitation is no longer waiting.",
    "platform.errors.invite-too-soon":
      "This invitation was just sent. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
    "platform.errors.pending-invitations-limit":
      "Too many invitations are waiting.",
    "platform.errors.accounts-timeout":
      "The accounts could not be read in time. Try again.",
    "mail.operator.subject": "Invitation to operate pulsarix",
    "mail.operator.hello": "Hello,",
    "mail.operator.body":
      "{inviter} invites you to operate the pulsarix platform as {role}.",
    "mail.operator.action": "Accept the invitation",
    "mail.operator.expires": "This link expires on {date}.",
    "mail.operator.ignore":
      "If you did not expect this invitation, ignore this message.",
    "mail.operator.role.owner": "an owner",
    "mail.operator.role.admin": "an administrator",
    "mail.operator.role.viewer": "a viewer",
  },
  fr: {
    "platform.errors.not-found": "Ceci n'existe pas.",
    "platform.errors.forbidden":
      "Votre rôle d'opérateur ne permet pas cette action.",
    "platform.errors.already-operator": "Cette personne est déjà opérateur.",
    "platform.errors.last-owner": "La plateforme doit garder un propriétaire.",
    "platform.errors.account-not-found": "Aucun compte n'a cette adresse.",
    "platform.errors.account-disabled": "Ce compte est désactivé.",
    "platform.errors.email-invalid": "Cette adresse e-mail n'est pas valide.",
    "platform.errors.role-invalid": "Ce rôle n'existe pas.",
    "platform.errors.email-not-verified":
      "Vérifiez votre adresse e-mail avant d'accepter.",
    "platform.errors.email-mismatch":
      "Cette invitation a été envoyée à une autre adresse.",
    "platform.errors.invitation-invalid":
      "Cette invitation n'est plus valable.",
    "platform.errors.invitation-not-pending":
      "Cette invitation n'est plus en attente.",
    "platform.errors.invite-too-soon":
      "Cette invitation vient d'être envoyée. Réessayez dans {minutes, plural, one {# minute} other {# minutes}}.",
    "platform.errors.pending-invitations-limit":
      "Trop d'invitations sont en attente.",
    "platform.errors.accounts-timeout":
      "Les comptes n'ont pas pu être lus à temps. Réessayez.",
    "mail.operator.subject": "Invitation à exploiter pulsarix",
    "mail.operator.hello": "Bonjour,",
    "mail.operator.body":
      "{inviter} vous invite à exploiter la plateforme pulsarix en tant que {role}.",
    "mail.operator.action": "Accepter l'invitation",
    "mail.operator.expires": "Ce lien expire le {date}.",
    "mail.operator.ignore":
      "Si vous n'attendiez pas cette invitation, ignorez ce message.",
    "mail.operator.role.owner": "propriétaire",
    "mail.operator.role.admin": "administrateur ou administratrice",
    "mail.operator.role.viewer": "lecteur ou lectrice",
  },
};

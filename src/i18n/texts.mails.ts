// The words of the mails and of the unsubscribe page, as ICU messages with
// named placeholders, by language. Keys are stable: the database overrides them
// by key (src/core/translations). In French, write `l''{x}`, never `l'{x}`.

const en = {
  "mail.invitation.subject": "Invitation to join {organisation} on pulsarix",
  "mail.invitation.hello": "Hello {name},",
  "mail.invitation.body":
    "{organisation} invites you to join pulsarix as {role}.",
  "mail.invitation.action": "Accept the invitation",
  "mail.invitation.expires": "This link expires on {date}.",
  "mail.invitation.ignore":
    "If you did not expect this invitation, ignore this message: no account is made without you.",
  "mail.invitation.role.owner": "an owner",
  "mail.invitation.role.admin": "an administrator",
  "mail.invitation.role.member": "a member",
  "mail.invitation.role.viewer": "a viewer",

  "mail.document.subject.invitation": "{organisation}: {document} to sign",
  "mail.document.subject.reminder": "Reminder: {document} to sign",
  "mail.document.hello": "Hello {name},",
  "mail.document.invitation":
    "{organisation} asks you to complete and sign this document: {document}.",
  "mail.document.reminder":
    "{organisation} is still waiting for you to complete and sign this document: {document}.",
  "mail.document.action": "Open the document",
  "mail.document.expires":
    "This link works until {date}. It is yours: do not forward it.",
  "mail.document.ignore": "If you did not expect this, ignore this message.",
  "mail.document.signed.subject": "Signed: {document}",
  "mail.document.signed.signer":
    "You signed this document from {organisation}: {document}.",
  "mail.document.signed.sender": "{signer} signed this document: {document}.",
  "mail.document.signed.attached": "The signed file is attached.",
  "mail.document.signed.tooLarge":
    "The signed file is too large to be attached. Download it with this link.",
  "mail.document.signed.action": "Get the signed document",
  "mail.document.signed.fingerprint": "SHA-256 of the signed file:",

  "mail.tracking.subject": "We received your report on {project}",
  "mail.tracking.body": "Thank you: your report on {project} reached the team.",
  "mail.tracking.follow":
    "Follow what happens to it here (keep this link private):",
  "mail.tracking.ignore": "If you did not send a report, ignore this e-mail.",

  "mail.reporter.subject": "News on your report on {project}",
  "mail.reporter.intro": "The team of {project} has news on your report.",
  "mail.reporter.replies":
    "{count, plural, one {The team replied:} other {The team replied (# replies):}}",
  "mail.reporter.repliesLinked":
    "{count, plural, one {The team replied to your report.} other {The team replied # times.}}",
  "mail.reporter.state": "Its state is now: {state}.",
  "mail.reporter.states.received": "Received",
  "mail.reporter.states.inProgress": "In progress",
  "mail.reporter.states.resolved": "Resolved",
  "mail.reporter.states.declined": "Declined",
  "mail.reporter.reason": "Reason: {reason}",
  "mail.reporter.open": "Read it and answer here:",
  "mail.reporter.unsubscribe": "Stop these e-mails:",

  "page.unsubscribe.title": "Request e-mails",
  "page.unsubscribe.ask": "Stop the e-mails about your report?",
  "page.unsubscribe.button": "Unsubscribe",
  "page.unsubscribe.done": "Done: you will not get these e-mails any more.",

  "mail.digest.subject":
    "{count, plural, one {# unread notification} other {# unread notifications}} on {organisation}",
  "mail.digest.hello": "Hello {name},",
  "mail.digest.intro": "Here is what you have not read yet on {organisation}:",
  "mail.digest.someone": "Someone",
  "mail.digest.line.mention": "{actor} mentioned you on {key}: {title}",
  "mail.digest.line.assigned": "{actor} assigned {key} to you: {title}",
  "mail.digest.line.watchedChange":
    "{actor} changed {key}, which you watch: {title}",
  "mail.digest.line.clientReplied": "A client replied on {key}: {title}",
  "mail.digest.line.clientResolved":
    "A client confirms {key} is resolved: {title}",
  "mail.digest.line.clientReopened": "A client reopened {key}: {title}",
  "mail.digest.line.automation":
    "An automation notifies you about {key}: {title}",
  "mail.digest.line.newRequest":
    "New request {reference} in {project}: {title}",
  "mail.digest.line.timeLogged":
    "{actor} logged time for you on {key}: {title}",
  "mail.digest.line.timerRunning":
    "Your timer on {key} has been running for 10 hours: {title}",
  "mail.digest.more": "And {count} more.",
  "mail.digest.action": "Open your notifications",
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
};

const fr: Record<keyof typeof en, string> = {
  "mail.invitation.subject":
    "Invitation à rejoindre {organisation} sur pulsarix",
  "mail.invitation.hello": "Bonjour {name},",
  "mail.invitation.body":
    "{organisation} vous invite à rejoindre pulsarix en tant que {role}.",
  "mail.invitation.action": "Accepter l'invitation",
  "mail.invitation.expires": "Ce lien expire le {date}.",
  "mail.invitation.ignore":
    "Si vous n'attendiez pas cette invitation, ignorez ce message : aucun compte n'est créé sans vous.",
  "mail.invitation.role.owner": "propriétaire",
  "mail.invitation.role.admin": "administrateur ou administratrice",
  "mail.invitation.role.member": "membre",
  "mail.invitation.role.viewer": "lecteur ou lectrice",

  "mail.tracking.subject": "Nous avons reçu votre signalement sur {project}",
  "mail.tracking.body":
    "Merci : votre signalement sur {project} est arrivé à l'équipe.",
  "mail.tracking.follow": "Suivez son avancement ici (gardez ce lien privé) :",
  "mail.tracking.ignore":
    "Si vous n'avez envoyé aucun signalement, ignorez cet e-mail.",

  "mail.reporter.subject": "Du nouveau sur votre signalement sur {project}",
  "mail.reporter.intro":
    "L'équipe de {project} a du nouveau sur votre signalement.",
  "mail.reporter.replies":
    "{count, plural, one {L'équipe a répondu :} other {L'équipe a répondu (# réponses) :}}",
  "mail.reporter.repliesLinked":
    "{count, plural, one {L'équipe a répondu à votre signalement.} other {L'équipe a répondu # fois.}}",
  "mail.reporter.state": "Son état est maintenant : {state}.",
  "mail.reporter.states.received": "Reçu",
  "mail.reporter.states.inProgress": "En cours",
  "mail.reporter.states.resolved": "Résolu",
  "mail.reporter.states.declined": "Refusé",
  "mail.reporter.reason": "Motif : {reason}",
  "mail.reporter.open": "Lisez-le et répondez ici :",
  "mail.reporter.unsubscribe": "Ne plus recevoir ces e-mails :",

  "page.unsubscribe.title": "E-mails de suivi",
  "page.unsubscribe.ask":
    "Ne plus recevoir les e-mails de suivi de votre signalement ?",
  "page.unsubscribe.button": "Me désabonner",
  "page.unsubscribe.done": "C'est fait : vous ne recevrez plus ces e-mails.",

  "mail.digest.subject":
    "{count, plural, one {# notification non lue} other {# notifications non lues}} sur {organisation}",
  "mail.digest.hello": "Bonjour {name},",
  "mail.digest.intro":
    "Voici ce que vous n'avez pas encore lu sur {organisation} :",
  "mail.digest.someone": "Quelqu'un",
  "mail.digest.line.mention": "{actor} vous a mentionné sur {key} : {title}",
  "mail.digest.line.assigned": "{actor} vous a assigné {key} : {title}",
  "mail.digest.line.watchedChange":
    "{actor} a modifié {key}, que vous suivez : {title}",
  "mail.digest.line.clientReplied": "Un client a répondu sur {key} : {title}",
  "mail.digest.line.clientResolved":
    "Un client confirme que {key} est résolu : {title}",
  "mail.digest.line.clientReopened": "Un client a rouvert {key} : {title}",
  "mail.digest.line.automation":
    "Une automatisation vous signale {key} : {title}",
  "mail.digest.line.newRequest":
    "Nouvelle demande {reference} dans {project} : {title}",
  "mail.digest.line.timeLogged":
    "{actor} a saisi du temps pour vous sur {key} : {title}",
  "mail.digest.line.timerRunning":
    "Votre minuteur sur {key} tourne depuis 10 heures : {title}",
  "mail.digest.more": "Et {count} de plus.",
  "mail.digest.action": "Ouvrir vos notifications",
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
  "mail.document.subject.invitation": "{organisation} : {document} à signer",
  "mail.document.subject.reminder": "Rappel : {document} à signer",
  "mail.document.hello": "Bonjour {name},",
  "mail.document.invitation":
    "{organisation} vous demande de remplir et de signer ce document : {document}.",
  "mail.document.reminder":
    "{organisation} attend toujours que vous remplissiez et signiez ce document : {document}.",
  "mail.document.action": "Ouvrir le document",
  "mail.document.expires":
    "Ce lien fonctionne jusqu’au {date}. Il vous est personnel : ne le transférez pas.",
  "mail.document.ignore": "Si vous n’attendiez pas ce message, ignorez-le.",
  "mail.document.signed.subject": "Signé : {document}",
  "mail.document.signed.signer":
    "Vous avez signé ce document de {organisation} : {document}.",
  "mail.document.signed.sender": "{signer} a signé ce document : {document}.",
  "mail.document.signed.attached": "Le fichier signé est joint.",
  "mail.document.signed.tooLarge":
    "Le fichier signé est trop volumineux pour être joint. Téléchargez-le avec ce lien.",
  "mail.document.signed.action": "Obtenir le document signé",
  "mail.document.signed.fingerprint": "SHA-256 du fichier signé :",
};

export const mailTexts = { en, fr };

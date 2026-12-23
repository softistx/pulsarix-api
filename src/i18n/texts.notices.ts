// The refusals of the notifications, then the words of the notices, as ICU
// messages.

const en = {
  "notifications.errors.unknown-type": "This notification type does not exist.",
  "notifications.errors.channel-locked":
    "In-app notifications cannot be turned off.",
  "notifications.errors.invalid-preferences":
    "These notification preferences are not valid.",
};

const fr: Record<keyof typeof en, string> = {
  "notifications.errors.unknown-type": "Ce type de notification n'existe pas.",
  "notifications.errors.channel-locked":
    "Les notifications dans l'application ne peuvent pas être désactivées.",
  "notifications.errors.invalid-preferences":
    "Ces préférences de notification ne sont pas valides.",
};

export const noticesTexts = { en, fr };

// No error texts: kept out of the errors' catalogue.
const wordsEn = {
  "notice.title.mention": "{actor} mentioned you on {key}",
  "notice.title.assigned": "{actor} assigned {key} to you",
  "notice.title.watchedChange": "{actor} updated {key}",
  "notice.title.clientReplied": "A client replied on {key}",
  "notice.title.clientResolved": "A client marked {key} as resolved",
  "notice.title.clientReopened": "A client reopened {key}",
  "notice.title.automation": "An automation notified you on {key}",
  "notice.someone": "Someone",
};

const wordsFr: Record<keyof typeof wordsEn, string> = {
  "notice.title.mention": "{actor} vous a mentionné sur {key}",
  "notice.title.assigned": "{actor} vous a assigné {key}",
  "notice.title.watchedChange": "{actor} a modifié {key}",
  "notice.title.clientReplied": "Un client a répondu sur {key}",
  "notice.title.clientResolved": "Un client a marqué {key} comme résolu",
  "notice.title.clientReopened": "Un client a rouvert {key}",
  "notice.title.automation": "Une automatisation vous a notifié sur {key}",
  "notice.someone": "Quelqu'un",
};

export const noticeWords = { en: wordsEn, fr: wordsFr };

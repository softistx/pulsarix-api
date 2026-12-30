// The time-tracking module's error texts.
const en: Record<string, string> = {
  "time-tracking.errors.disabled": "This organisation does not track time.",
  "time-tracking.errors.entry-not-found": "This time entry does not exist.",
  "time-tracking.errors.future-date": "Time cannot be logged for a future day.",
  "time-tracking.errors.unknown-member":
    "This person is not a member of the organisation.",
  "time-tracking.errors.issue-holds-time":
    "This issue holds logged time: move the time to another issue, or cancel the issue instead.",
  "time-tracking.errors.same-issue":
    "Choose another issue to move the time to.",
  "time-tracking.errors.stale-version":
    "This time entry changed in the meantime. Reload it and try again.",
  "time-tracking.errors.no-timer": "No timer is running.",
};

const fr: Record<keyof typeof en, string> = {
  "time-tracking.errors.disabled":
    "Cette organisation ne fait pas de suivi du temps.",
  "time-tracking.errors.entry-not-found": "Cette saisie de temps n'existe pas.",
  "time-tracking.errors.future-date":
    "Impossible de saisir du temps pour un jour à venir.",
  "time-tracking.errors.unknown-member":
    "Cette personne n'est pas membre de l'organisation.",
  "time-tracking.errors.issue-holds-time":
    "Ce ticket contient du temps saisi : déplacez le temps vers un autre ticket, ou annulez le ticket.",
  "time-tracking.errors.same-issue":
    "Choisissez un autre ticket vers lequel déplacer le temps.",
  "time-tracking.errors.stale-version":
    "Cette saisie a changé entre-temps. Rechargez-la et réessayez.",
  "time-tracking.errors.no-timer": "Aucun minuteur n'est en cours.",
};

export const timeTrackingTexts = { en, fr };

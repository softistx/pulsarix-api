// The time-tracking module's error texts.
const en: Record<string, string> = {
  "time-tracking.errors.disabled": "This organisation does not track time.",
  "time-tracking.errors.entry-not-found": "This time entry does not exist.",
  "time-tracking.errors.future-date": "Time cannot be logged for a future day.",
  "time-tracking.errors.unknown-member":
    "This person is not a member of the organisation.",
  "time-tracking.errors.entry-billed":
    "This time is billed: release its billing first.",
  "time-tracking.errors.issue-holds-time":
    "This issue holds logged time: move the time to another issue, or cancel the issue instead.",
  "time-tracking.errors.same-issue":
    "Choose another issue to move the time to.",
  "time-tracking.errors.stale-version":
    "This time entry changed in the meantime. Reload it and try again.",
  "time-tracking.errors.no-timer": "No timer is running.",
  "time-tracking.errors.too-many-tickets":
    "Too many tickets carry these labels: narrow the filter to some projects.",
};

const fr: Record<keyof typeof en, string> = {
  "time-tracking.errors.disabled":
    "Cette organisation ne fait pas de suivi du temps.",
  "time-tracking.errors.entry-not-found": "Cette saisie de temps n'existe pas.",
  "time-tracking.errors.future-date":
    "Impossible de saisir du temps pour un jour à venir.",
  "time-tracking.errors.unknown-member":
    "Cette personne n'est pas membre de l'organisation.",
  "time-tracking.errors.entry-billed":
    "Ce temps est facturé : libérez d'abord sa facturation.",
  "time-tracking.errors.issue-holds-time":
    "Ce ticket contient du temps saisi : déplacez le temps vers un autre ticket, ou annulez le ticket.",
  "time-tracking.errors.same-issue":
    "Choisissez un autre ticket vers lequel déplacer le temps.",
  "time-tracking.errors.stale-version":
    "Cette saisie a changé entre-temps. Rechargez-la et réessayez.",
  "time-tracking.errors.no-timer": "Aucun minuteur n'est en cours.",
  "time-tracking.errors.too-many-tickets":
    "Trop de tickets portent ces étiquettes : limitez le filtre à certains projets.",
};

export const timeTrackingTexts = { en, fr };

// No error texts: the words of the CSV export, kept out of the errors' catalogue.
const wordsEn = {
  "time.csv.file": "time",
  "time.csv.date": "Date",
  "time.csv.project": "Project",
  "time.csv.ticket": "Ticket",
  "time.csv.title": "Title",
  "time.csv.person": "Person",
  "time.csv.hours": "Hours",
  "time.csv.note": "Note",
  "time.csv.source": "Source",
  "time.csv.manual": "Manual",
  "time.csv.timer": "Timer",
};

const wordsFr: Record<keyof typeof wordsEn, string> = {
  "time.csv.file": "temps",
  "time.csv.date": "Date",
  "time.csv.project": "Projet",
  "time.csv.ticket": "Ticket",
  "time.csv.title": "Titre",
  "time.csv.person": "Personne",
  "time.csv.hours": "Heures",
  "time.csv.note": "Note",
  "time.csv.source": "Origine",
  "time.csv.manual": "Saisie",
  "time.csv.timer": "Minuteur",
};

export const timeTrackingWords = { en: wordsEn, fr: wordsFr };

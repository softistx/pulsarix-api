const en: Record<string, string> = {
  "billing.errors.disabled": "This organisation does not bill its time.",
  "billing.errors.unknown-member":
    "A rate can only be set for a member of the organisation.",
  "billing.errors.not-found": "Billing not found.",
  "billing.errors.changed":
    "What would be billed has changed. Check the preview again.",
  "billing.errors.nothing-to-bill": "There is no time to bill.",
  "billing.errors.unpriced":
    "Some tickets have no rate. Set one or leave them out.",
  "billing.errors.too-large":
    "Too much time for one billing. Narrow the period or leave tickets out.",
  "billing.errors.already-released": "This billing is already released.",
};

const fr: Record<keyof typeof en, string> = {
  "billing.errors.disabled": "Cette organisation ne facture pas son temps.",
  "billing.errors.unknown-member":
    "Un tarif ne peut être fixé que pour un membre de l'organisation.",
  "billing.errors.not-found": "Facturation introuvable.",
  "billing.errors.changed":
    "Ce qui serait facturé a changé. Vérifiez à nouveau l'aperçu.",
  "billing.errors.nothing-to-bill": "Il n'y a aucun temps à facturer.",
  "billing.errors.unpriced":
    "Des tickets n'ont pas de tarif. Fixez-en un ou écartez-les.",
  "billing.errors.too-large":
    "Trop de temps pour une facturation. Réduisez la période ou écartez des tickets.",
  "billing.errors.already-released": "Cette facturation est déjà libérée.",
};

export const billingTexts = { en, fr };

// The statement's words (`billing.csv.*`): no error code, so kept apart.
const wordsEn: Record<string, string> = {
  "billing.csv.file": "billing",
  "billing.csv.project": "Project",
  "billing.csv.ticket": "Ticket",
  "billing.csv.title": "Title",
  "billing.csv.hours": "Hours",
  "billing.csv.billed-hours": "Billed hours",
  "billing.csv.rate": "Hourly rate",
  "billing.csv.amount": "Amount",
  "billing.csv.currency": "Currency",
  "billing.csv.total": "Total",
};

const wordsFr: Record<keyof typeof wordsEn, string> = {
  "billing.csv.file": "facturation",
  "billing.csv.project": "Projet",
  "billing.csv.ticket": "Ticket",
  "billing.csv.title": "Titre",
  "billing.csv.hours": "Heures",
  "billing.csv.billed-hours": "Heures facturées",
  "billing.csv.rate": "Tarif horaire",
  "billing.csv.amount": "Montant",
  "billing.csv.currency": "Devise",
  "billing.csv.total": "Total",
};

export const billingWords = { en: wordsEn, fr: wordsFr };

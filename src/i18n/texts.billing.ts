const en: Record<string, string> = {
  "billing.errors.disabled": "This organisation does not bill its time.",
  "billing.errors.unknown-member":
    "A rate can only be set for a member of the organisation.",
};

const fr: Record<keyof typeof en, string> = {
  "billing.errors.disabled": "Cette organisation ne facture pas son temps.",
  "billing.errors.unknown-member":
    "Un tarif ne peut être fixé que pour un membre de l'organisation.",
};

export const billingTexts = { en, fr };

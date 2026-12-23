// The text of the glossary module's error codes, in each language; merged into
// `texts` by `texts.ts`.
export const glossaryTexts: Record<"en" | "fr", Record<string, string>> = {
  en: {
    "glossary.errors.not-found": "This term does not exist.",
    "glossary.errors.duplicate": 'The glossary already has the term "{term}".',
    "glossary.errors.too-many": "The glossary has at most {max} terms.",
    "glossary.errors.stale-version":
      "Someone else changed this term. Reload it, then try again.",
  },
  fr: {
    "glossary.errors.not-found": "Ce terme n'existe pas.",
    "glossary.errors.duplicate": "Le glossaire a déjà le terme « {term} ».",
    "glossary.errors.too-many": "Le glossaire compte {max} termes au plus.",
    "glossary.errors.stale-version":
      "Quelqu'un d'autre a modifié ce terme. Rechargez-le, puis réessayez.",
  },
};

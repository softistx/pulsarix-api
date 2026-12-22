import type { LocalizedText } from "../models";

// The words of the presets, in both languages. They are data a form is made
// from, not messages of the API.

const t = (en: string, fr: string): LocalizedText[] => [
  { language: "en", label: en },
  { language: "fr", label: fr },
];

export const presetNames = {
  report: t("Report", "Signalement"),
  idea: t("Idea", "Idée"),
  question: t("Question", "Question"),
  bug: t("Detailed bug", "Bug détaillé"),
  minimal: t("Minimal", "Minimal"),
};

export const presetDescriptions = {
  report: t("The widget's current form.", "Le formulaire actuel du widget."),
  idea: t("Collect suggestions.", "Recueillir des propositions."),
  question: t("Ask the team a question.", "Poser une question à l'équipe."),
  bug: t(
    "Enough to reproduce without asking again.",
    "De quoi reproduire sans redemander.",
  ),
  minimal: t("A title and a message.", "Un titre et un message."),
};

export const formTitles = {
  usual: t("New request", "Nouvelle demande"),
  idea: t("Suggest an idea", "Proposer une idée"),
  question: t("Ask a question", "Poser une question"),
};

export const intro = t(
  "Tell us what you need, we will look into it.",
  "Dites-nous ce dont vous avez besoin, nous allons regarder.",
);
export const thanks = t(
  "Thank you, your request has arrived.",
  "Merci, votre demande est bien arrivée.",
);

export const labels = {
  title: t("Summary", "Résumé"),
  description: t("Description", "Description"),
  type: t("Request type", "Type de demande"),
  impact: t("Impact for you", "Gravité pour vous"),
  email: t("Your email", "Votre e-mail"),
  attachments: t("Attachments", "Pièces jointes"),
  yourIdea: t("Your idea", "Votre idée"),
  details: t("Details", "Détails"),
  yourQuestion: t("Your question", "Votre question"),
  precisions: t("More details", "Précisions"),
  benefit: t("Expected benefit", "Bénéfice attendu"),
  steps: t("Steps to reproduce", "Étapes pour reproduire"),
  expected: t("Expected result", "Résultat attendu"),
  version: t("Version", "Version"),
  browser: t("Browser", "Navigateur"),
};

export const helps = {
  title: t("A short summary", "Un bref résumé"),
  description: t("Tell us what you need", "Décrivez ce dont vous avez besoin"),
  email: t("To get a tracking link", "Pour recevoir un lien de suivi"),
  attachments: t("Up to 3 files, 5 MB each", "3 fichiers au plus, 5 Mo chacun"),
  details: t(
    "What it would change for you",
    "Ce que cela changerait pour vous",
  ),
};

export const groupTitles = {
  request: t("Your request", "Votre demande"),
  reproduce: t("To reproduce", "Pour reproduire"),
  contact: t("Contact", "Contact"),
};

export const typeChoices = [
  { id: "bug", labels: t("Problem", "Problème") },
  { id: "question", labels: t("Question", "Question") },
  { id: "suggestion", labels: t("Suggestion", "Suggestion") },
];

export const impactChoices = [
  { id: "blocking", labels: t("Blocking", "Bloquant") },
  { id: "annoying", labels: t("Annoying", "Gênant") },
  { id: "minor", labels: t("Minor", "Mineur") },
];

export const versionOptions = [
  { id: "latest", labels: t("Latest", "La dernière") },
  { id: "previous", labels: t("Previous", "La précédente") },
  { id: "older", labels: t("Older", "Plus ancienne") },
];

import type { TemplateType } from "./projects.model";

// The templates a new project starts with (plan §20, A31), in the language of
// the organisation (its settings' `defaultLocale`): a Bug and a Story. The
// description is the plain string the issues module stores. Priority and
// labels stay at their defaults.
export type TemplateLanguage = "en" | "fr";

export interface DefaultTemplate {
  type: TemplateType;
  description: string;
}

const BUG: Record<TemplateLanguage, string> = {
  en: "## Steps to reproduce\n\n1. \n\n## Expected\n\n\n## Actual\n",
  fr: "## Étapes pour reproduire\n\n1. \n\n## Attendu\n\n\n## Obtenu\n",
};

const STORY: Record<TemplateLanguage, string> = {
  en: "As a …\nI want …\nso that …\n\n## Acceptance criteria\n\n- \n",
  fr: "En tant que …\nje veux …\nafin de …\n\n## Critères d'acceptation\n\n- \n",
};

export function defaultTemplates(
  language: TemplateLanguage,
): DefaultTemplate[] {
  return [
    { type: "bug", description: BUG[language] },
    { type: "story", description: STORY[language] },
  ];
}

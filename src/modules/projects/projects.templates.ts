import { say } from "../../i18n/say";
import type { TemplateType } from "./projects.model";

// The templates a new project starts with (plan §20, A31), in the language of
// the organisation (its settings' `defaultLocale`): a Bug and a Story. The
// description is the plain string the issues module stores. Priority and
// labels stay at their defaults.
export interface DefaultTemplate {
  type: TemplateType;
  description: string;
}

export function defaultTemplates(language: string): DefaultTemplate[] {
  return [
    { type: "bug", description: say("template.bug", language) },
    { type: "story", description: say("template.story", language) },
  ];
}

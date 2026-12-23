import type { AutomaticText, FormDefinition } from "../models";
import { sourceHash } from "./translation-state.rules";
import type { Translated } from "./translations.rules";

// What the translation rules' specs start from.
export const definitionOf = (
  title: string,
  french?: string,
): FormDefinition => ({
  title: [
    { language: "en", label: title },
    ...(french ? [{ language: "fr", label: french }] : []),
  ],
  intro: [],
  thanks: [],
  groups: [],
});

export const formOf = (
  draft: FormDefinition,
  extra: Partial<Translated> = {},
): Translated => ({
  draft,
  mainLanguage: "en",
  languages: ["en", "fr"],
  humanSources: [],
  ...extra,
});

export const automatic = (
  source: string,
  extra: Partial<AutomaticText> = {},
): AutomaticText => ({
  path: "title",
  language: "fr",
  text: "Auto",
  sourceHash: sourceHash(source),
  reviewed: false,
  proposal: null,
  confirmed: null,
  failure: null,
  ...extra,
});

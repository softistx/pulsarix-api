import { chainOf, FALLBACK_LANGUAGE } from "../../../i18n/chain";
import { exactText } from "../../../i18n/say";
import { shippedLanguages } from "../../../i18n/shipped";
import type { FormField, LocalizedText } from "../models";

// The words of the presets, one per shipped language that has them (a base
// language serves its variants). They are data a form is made from, so they
// are read when asked for: the database may have changed them since boot.

const textIn = (key: string, language: string): string | undefined => {
  for (const tag of chainOf(language)) {
    // English is its own entry below, never a stand-in for another language.
    if (tag === FALLBACK_LANGUAGE && language !== FALLBACK_LANGUAGE) return;
    const text = exactText(key, tag);
    if (text !== undefined) return text;
  }
  return undefined;
};

export function presetText(key: string): LocalizedText[] {
  const languages = new Set([
    "en",
    "fr",
    ...shippedLanguages().map(({ code }) => code),
  ]);
  return [...languages].flatMap((language) => {
    const label = textIn(`preset.${key}`, language);
    return label === undefined ? [] : [{ language, label }];
  });
}

export type PresetName = "report" | "idea" | "question" | "bug" | "minimal";

export const presetNames = (id: PresetName) => presetText(`name.${id}`);

export const presetDescriptions = (id: PresetName) =>
  presetText(`description.${id}`);

export const formTitle = (title: "usual" | "idea" | "question") =>
  presetText(`formTitle.${title}`);

export const intro = () => presetText("intro");

export const thanks = () => presetText("thanks");

export const label = (field: string) => presetText(`label.${field}`);

export const help = (field: string) => presetText(`help.${field}`);

export const groupTitle = (group: string) => presetText(`group.${group}`);

const choices = (group: string, ids: string[]) =>
  ids.map((id) => ({ id, labels: presetText(`${group}.${id}`) }));

export const typeChoices = () =>
  choices("type", ["bug", "question", "suggestion"]);

export const impactChoices = () =>
  choices("impact", ["blocking", "annoying", "minor"]);

const PRESET_CHOICES = { type: typeChoices, impact: impactChoices };

// The kept choices of `type` or `impact`, all of them when none is listed.
export function keptChoices(field: FormField, source: "type" | "impact") {
  const all = PRESET_CHOICES[source]();
  const presets = new Map(all.map((one) => [one.id, one.labels]));
  const listed = field.choices.length > 0 ? field.choices : all;
  return listed.flatMap((choice) => {
    const preset = presets.get(choice.id);
    return preset ? [{ id: choice.id, labels: choice.labels, preset }] : [];
  });
}

export const versionOptions = () =>
  choices("version", ["latest", "previous", "older"]);

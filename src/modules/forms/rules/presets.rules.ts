import type {
  FormDefinition,
  FormGroup,
  FormLanguage,
  FormPreset,
} from "../models";
import { custom, group, predefined, version } from "./preset-fields.rules";
import * as words from "./preset-texts.rules";
import { fillMain } from "./texts.rules";

// The forms a new one is copied from; it is then free to change.

const report = (): FormGroup[] => [
  group("main", [
    predefined("title"),
    predefined("email"),
    predefined("type"),
    predefined("impact"),
    predefined("description"),
    predefined("attachments"),
  ]),
];

const idea = (): FormGroup[] => [
  group("main", [
    predefined("title", { labels: words.labels.yourIdea, helps: [] }),
    predefined("description", {
      labels: words.labels.details,
      helps: words.helps.details,
    }),
    custom("benefit", words.labels.benefit),
    predefined("email"),
  ]),
];

const question = (): FormGroup[] => [
  group("main", [
    predefined("title", { labels: words.labels.yourQuestion, helps: [] }),
    predefined("description", { labels: words.labels.precisions, helps: [] }),
    predefined("email", { required: true }),
    predefined("attachments"),
  ]),
];

const bug = (main: FormLanguage): FormGroup[] => [
  group(
    "request",
    [
      predefined("title"),
      predefined("type"),
      predefined("impact"),
      predefined("description"),
    ],
    { title: words.groupTitles.request },
  ),
  group(
    "reproduce",
    [
      custom("steps", words.labels.steps, {}, { multiline: true }),
      custom("expected", words.labels.expected, {}, { multiline: true }),
      version(main),
      custom("browser", words.labels.browser),
    ],
    { title: words.groupTitles.reproduce, types: ["bug"] },
  ),
  group("contact", [predefined("email"), predefined("attachments")], {
    title: words.groupTitles.contact,
  }),
];

const minimal = (): FormGroup[] => [
  group("main", [predefined("title"), predefined("description")]),
];

const groups: Record<FormPreset, (main: FormLanguage) => FormGroup[]> = {
  report,
  idea,
  question,
  bug,
  minimal,
};

export const PRESETS = Object.keys(groups) as FormPreset[];

export function presetDefinition(
  preset: FormPreset,
  main: FormLanguage,
): FormDefinition {
  const title =
    preset === "idea" || preset === "question" ? preset : ("usual" as const);
  return fillMain(
    structuredClone({
      title: words.formTitles[title],
      intro: words.intro,
      thanks: words.thanks,
      groups: groups[preset](main),
    }),
    main,
  );
}

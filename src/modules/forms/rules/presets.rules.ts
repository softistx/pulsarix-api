import type {
  FormDefinition,
  FormGroup,
  FormLanguage,
  FormPreset,
} from "../models";
import { withCodes } from "./codes.rules";
import { gridded } from "./grid-conversion.rules";
import { custom, group, predefined, version } from "./preset-fields.rules";
import * as words from "./preset-texts.rules";
import { fillMain } from "./texts.rules";
import { onlyTypes } from "./type-limit.rules";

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
    predefined("title", { labels: words.label("yourIdea"), helps: [] }),
    predefined("description", {
      labels: words.label("details"),
      helps: words.help("details"),
    }),
    custom("benefit", words.label("benefit")),
    predefined("email"),
  ]),
];

const question = (): FormGroup[] => [
  group("main", [
    predefined("title", { labels: words.label("yourQuestion"), helps: [] }),
    predefined("description", { labels: words.label("precisions"), helps: [] }),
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
    { title: words.groupTitle("request") },
  ),
  group(
    "reproduce",
    [
      custom("steps", words.label("steps"), { multiline: true }),
      custom("expected", words.label("expected"), { multiline: true }),
      version(main),
      custom("browser", words.label("browser")),
    ],
    {
      title: words.groupTitle("reproduce"),
      condition: onlyTypes(["bug"]),
    },
  ),
  group("contact", [predefined("email"), predefined("attachments")], {
    title: words.groupTitle("contact"),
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
  const filled = fillMain(
    structuredClone({
      title: words.formTitle(title),
      intro: words.intro(),
      thanks: words.thanks(),
      groups: groups[preset](main).map(gridded),
    }),
    main,
  );
  return withCodes(filled, { main });
}

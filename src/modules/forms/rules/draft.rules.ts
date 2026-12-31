import { unshipped } from "../../../core/languages";
import type { FieldIssue } from "../../../core/shared/errors";
import { isShipped } from "../../../i18n/shipped";
import type {
  FormBlock,
  FormChoice,
  FormCondition,
  FormDefinition,
  FormField,
  FormGroup,
  FormLanguage,
  LocalizedText,
  RequestType,
} from "../models";
import { blocksOf } from "./blocks.rules";
import { withBlocks } from "./blocks-save.rules";
import { withCodes } from "./codes.rules";
import { conditionIssues } from "./condition-checks.rules";
import { withGrid } from "./grid-save.rules";
import { type ConditionInput, mergedCondition } from "./type-limit.rules";

// A draft as the API gives it, turned into the stored shape: texts trimmed,
// blank ones dropped, a language given twice or not shipped reported. What an
// older client leaves out (codes, conditions, the grid, blocks) is kept from the stored
// draft.

const DEFAULT_COLOUR = "#6b7280";

export interface TextInput {
  language: string;
  label?: string | null;
}

export interface ChoiceInput {
  id: string;
  labels?: TextInput[] | null;
}

export interface FieldInput {
  id: string;
  source: FormField["source"];
  kind?: FormField["kind"];
  code?: string | null;
  options?:
    | {
        id: string;
        code?: string | null;
        label: string;
        colour?: string | null;
      }[]
    | null;
  condition?: ConditionInput | null;
  labels?: TextInput[] | null;
  helps?: TextInput[] | null;
  required?: boolean | null;
  hidden?: boolean | null;
  multiline?: boolean | null;
  width?: FormField["width"] | null;
  span?: number | null;
  newLine?: boolean | null;
  types?: RequestType[] | null;
  hostKey?: string | null;
  choices?: ChoiceInput[] | null;
  optionLabels?: ChoiceInput[] | null;
}

export interface BlockInput {
  id: string;
  kind: FormBlock["kind"];
  tone?: FormBlock["tone"];
  texts?: TextInput[] | null;
  condition?: ConditionInput | null;
}

export interface GroupInput {
  id: string;
  title?: TextInput[] | null;
  help?: TextInput[] | null;
  types?: RequestType[] | null;
  condition?: ConditionInput | null;
  columns?: number | null;
  mixedWidths?: boolean | null;
  fields: FieldInput[];
  blocks?: BlockInput[] | null;
  order?: string[] | null;
}

export interface DefinitionInput {
  title?: TextInput[] | null;
  intro?: TextInput[] | null;
  thanks?: TextInput[] | null;
  groups: GroupInput[];
}

const id = (path: string): FieldIssue => ({
  path,
  code: "forms.errors.duplicate",
});

// What a definition is read with: the issues found so far, which languages it
// may name, the stored conditions and the items whose condition was sent.
interface Read {
  issues: FieldIssue[];
  accepts: (language: string) => boolean;
  stored: Map<string, FormCondition | null>;
  groups: Map<string, FormGroup>;
  blocks: Map<string, FormBlock>;
  sent: Set<string>;
}

function textsOf(
  input: TextInput[] | null | undefined,
  path: string,
  { issues, accepts }: Read,
): LocalizedText[] {
  const seen = new Set<string>();
  return (input ?? []).flatMap((entry) => {
    const { language } = entry;
    if (!accepts(language)) issues.push(unshipped(path, language));
    if (seen.has(language)) issues.push(id(path));
    seen.add(language);
    const label = entry.label?.trim();
    return label ? [{ language, label }] : [];
  });
}

const choicesOf = (
  input: ChoiceInput[] | null | undefined,
  path: string,
  read: Read,
): FormChoice[] =>
  (input ?? []).map((choice) => ({
    id: choice.id,
    labels: textsOf(choice.labels, `${path}.${choice.id}`, read),
  }));

const optionsOf = (input: FieldInput["options"]): FormField["options"] =>
  (input ?? []).map((option) => ({
    id: option.id,
    code: option.code?.trim() ?? "",
    label: option.label.trim(),
    colour: option.colour ?? DEFAULT_COLOUR,
  }));

function conditionOf(
  input: Pick<FieldInput, "condition" | "types">,
  at: string,
  { issues, stored, sent }: Read,
): FormCondition | null {
  const types = input.types ?? [];
  if (new Set(types).size < types.length) issues.push(id(`${at}.types`));
  if (input.condition) sent.add(at);
  return mergedCondition(input, stored.get(at) ?? null);
}

function fieldOf(input: FieldInput, read: Read): FormField {
  const at = `fields.${input.id}`;
  return {
    id: input.id,
    code: input.code?.trim() ?? "",
    source: input.source,
    kind: input.kind ?? null,
    options: optionsOf(input.options),
    labels: textsOf(input.labels, `${at}.labels`, read),
    helps: textsOf(input.helps, `${at}.helps`, read),
    required: input.required ?? false,
    hidden: input.hidden ?? false,
    multiline: input.multiline ?? false,
    width: input.width ?? "auto",
    span: null,
    newLine: false,
    condition: conditionOf(input, at, read),
    hostKey: input.hostKey?.trim() || null,
    choices: choicesOf(input.choices, `${at}.choices`, read),
    optionLabels: choicesOf(input.optionLabels, `${at}.optionLabels`, read),
  };
}

function blockOf(input: BlockInput, read: Read): FormBlock {
  const at = `blocks.${input.id}`;
  const callout = input.kind === "callout";
  const before = read.blocks.get(input.id)?.tone;
  return {
    id: input.id,
    kind: input.kind,
    tone: input.tone ?? (callout ? (before ?? "info") : null),
    texts: textsOf(input.texts, `${at}.texts`, read),
    condition: conditionOf(input, at, read),
  };
}

function groupOf(input: GroupInput, read: Read): FormGroup {
  const at = `groups.${input.id}`;
  const group = {
    id: input.id,
    title: textsOf(input.title, `${at}.title`, read),
    help: textsOf(input.help, `${at}.help`, read),
    condition: conditionOf(input, at, read),
    columns: null,
    mixedWidths: false,
    fields: input.fields.map((field) => fieldOf(field, read)),
  };
  const gridded = withGrid(group, input, read.groups.get(input.id));
  const stored = read.groups.get(input.id);
  return withBlocks(gridded, input, stored, (block) => blockOf(block, read));
}

const conditionsOf = (definition: FormDefinition | undefined) =>
  new Map(
    (definition?.groups ?? []).flatMap((group) => [
      [`groups.${group.id}`, group.condition ?? null] as const,
      ...group.fields.map(
        (field) => [`fields.${field.id}`, field.condition ?? null] as const,
      ),
      ...blocksOf(group).map(
        (block) => [`blocks.${block.id}`, block.condition ?? null] as const,
      ),
    ]),
  );

export function toDefinition(
  input: DefinitionInput,
  accepts: Read["accepts"] = isShipped,
  from: { stored?: FormDefinition; main?: FormLanguage } = {},
): {
  definition: FormDefinition;
  issues: FieldIssue[];
} {
  const issues: FieldIssue[] = [];
  const stored = conditionsOf(from.stored);
  const groups = new Map(from.stored?.groups.map((group) => [group.id, group]));
  const blocks = new Map(
    from.stored?.groups.flatMap(blocksOf).map((block) => [block.id, block]),
  );
  const sent = new Set<string>();
  const read = { issues, accepts, stored, groups, blocks, sent };
  const given = {
    title: textsOf(input.title, "title", read),
    intro: textsOf(input.intro, "intro", read),
    thanks: textsOf(input.thanks, "thanks", read),
    groups: input.groups.map((group) => groupOf(group, read)),
  };
  const definition = withCodes(given, {
    main: from.main ?? "en",
    stored: from.stored,
  });
  issues.push(...conditionIssues(definition, read.sent));
  return { definition, issues };
}

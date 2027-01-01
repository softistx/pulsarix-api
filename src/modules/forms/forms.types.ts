import type { FormBlock, FormField, RequestType } from "./models";
import type { ConditionInput } from "./rules/type-limit.rules";

// A draft as the API gives it.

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
  customFieldId?: string | null;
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

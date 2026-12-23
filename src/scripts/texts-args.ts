import { parseArgs } from "node:util";
import { localeSchema } from "@softistx/graphql-scalars";
import { TEXT_SCOPES, type TextScope } from "../i18n/overrides";

// What the two texts scripts (texts-import.ts, texts-export.ts) are told: a
// scope, a language and a file.
export interface TextsArgs {
  scope: TextScope;
  language: string;
  file: string | undefined;
}

export function parseTextsArgs(argv: string[], usage: string): TextsArgs {
  const { values } = parseArgs({
    args: argv,
    options: {
      scope: { type: "string" },
      language: { type: "string" },
      file: { type: "string" },
    },
    strict: true,
  });
  const scope = TEXT_SCOPES.find((one) => one === values.scope);
  if (!scope) {
    throw new Error(`--scope must be ${TEXT_SCOPES.join(", ")}\n${usage}`);
  }
  const language = values.language ?? "";
  if (!localeSchema.safeParse(language).success) {
    throw new Error(`--language "${language}" is not a language tag\n${usage}`);
  }
  return { scope, language, file: values.file };
}

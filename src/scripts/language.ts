import { parseArgs } from "node:util";
import { localeSchema } from "@softistx/graphql-scalars";
import type { LanguageChange } from "../core/languages/languages.service";
import { FALLBACK_LANGUAGE } from "../i18n/chain";

// Adds a language to those the product ships, or retires one (records keep
// naming it). Adding one already there changes its names and un-retires it.
//
//   bun dist/scripts/language.js add <tag> --label en=<name> [--label <tag>=<name>] [--order <n>]
//   bun dist/scripts/language.js retire <tag>

export const usage =
  "usage: bun dist/scripts/language.js add <tag> --label en=<name> [--label <tag>=<name>] [--order <n>] | retire <tag>";

const refuse = (why: string): never => {
  throw new Error(`${why}\n${usage}`);
};

function labelsOf(entries: string[]): Record<string, string> {
  const labels = entries.map((entry) => {
    const [tag, ...name] = entry.split("=");
    const label = name.join("=").trim();
    if (!localeSchema.safeParse(tag).success || !label) {
      return refuse(`--label "${entry}" is not <tag>=<name>`);
    }
    return [tag, label] as const;
  });
  return Object.fromEntries(labels);
}

export function parseLanguageArgs(argv: string[]): LanguageChange {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      label: { type: "string", multiple: true, default: [] },
      order: { type: "string" },
    },
    allowPositionals: true,
    strict: true,
  });
  const [action, code = "", ...rest] = positionals;
  if (rest.length > 0) return refuse("too many arguments");
  if (!localeSchema.safeParse(code).success) {
    return refuse(`"${code}" is not a language tag`);
  }
  if (action === "retire") {
    if (code === FALLBACK_LANGUAGE) return refuse("English cannot be retired");
    return { action, code };
  }
  if (action !== "add") return refuse("add or retire");
  const labels = labelsOf(values.label as string[]);
  if (!labels["en"]) return refuse("--label en=<name> is required");
  const order = values.order === undefined ? undefined : Number(values.order);
  if (order !== undefined && !(Number.isInteger(order) && order >= 0)) {
    return refuse(`--order "${values.order}" is not a position`);
  }
  return { action, code, labels, order };
}

async function main() {
  const change = parseLanguageArgs(Bun.argv.slice(2));
  // Imported here: the config modules open their connections on import.
  const { closeDatabases, coreMongo } = await import("../config/db");
  const { LanguagesService } = await import(
    "../core/languages/languages.service"
  );
  try {
    await new LanguagesService(coreMongo).change(change);
    console.log(`${change.code}: ${change.action} done`);
  } finally {
    await closeDatabases();
  }
}

if (import.meta.main) {
  main().then(
    () => process.exit(0),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}

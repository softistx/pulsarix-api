import { parseTextsArgs } from "./texts-args";

// The texts to translate into a language, as JSON: by key, the English text,
// the one the code ships and the one the database holds. Fill each `text` and
// give the file back to texts-import.js.
//
//   bun dist/scripts/texts-export.js --scope api|app|widget --language <tag> [--file texts.json]

export const usage =
  "usage: bun dist/scripts/texts-export.js --scope api|app|widget --language <tag> [--file <file.json>]";

async function main() {
  const { scope, language, file } = parseTextsArgs(Bun.argv.slice(2), usage);
  // Imported here: the config modules open their connections on import.
  const { closeDatabases, coreMongo } = await import("../config/db");
  const { TranslationsService } = await import(
    "../core/translations/translations.service"
  );
  try {
    const texts = await new TranslationsService(coreMongo).export(
      scope,
      language,
    );
    const json = `${JSON.stringify(texts, null, 2)}\n`;
    if (file) await Bun.write(file, json);
    else process.stdout.write(json);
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

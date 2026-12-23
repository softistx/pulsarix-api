import { parseTextsArgs } from "./texts-args";

// The operator's import of translated texts, run in the api container:
//
//   bun dist/scripts/texts-import.js --scope api|app|widget --language <tag> --file texts.json
//
// The file is a JSON object by key: a text, `{ "text": … }` as the export
// writes it, or null to drop the key's text. All or nothing; a running server
// reads the texts within seconds.

export const usage =
  "usage: bun dist/scripts/texts-import.js --scope api|app|widget --language <tag> --file <file.json>";

async function main() {
  const { scope, language, file } = parseTextsArgs(Bun.argv.slice(2), usage);
  if (!file) throw new Error(`missing --file\n${usage}`);
  const content: unknown = await Bun.file(file).json();
  // Imported here: the config modules open their connections on import.
  const { closeDatabases, coreMongo } = await import("../config/db");
  const { changesOfFile } = await import(
    "../core/translations/translations.rules"
  );
  const { TranslationsService } = await import(
    "../core/translations/translations.service"
  );
  try {
    const changed = await new TranslationsService(coreMongo).import({
      scope,
      language,
      changes: changesOfFile(content),
    });
    console.log(`${changed} ${scope} texts changed for ${language}`);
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

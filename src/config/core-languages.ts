import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { coreMigrations } from "../core/migrations/core";
import { loadLanguagesAndTexts } from "../core/translations/translations.load";
import type { CoreMongo } from "./db";

// The core database's data, at boot: its migrations, then the languages they
// ship and the texts it holds, before the server listens. A failure ends the process (exit 1).
export async function seedLanguagesAtBoot(
  core: CoreMongo,
  exit: (code: number) => never = process.exit,
): Promise<void> {
  try {
    await migrate(dbOf(core), coreMigrations);
    await loadLanguagesAndTexts(core);
  } catch (error) {
    console.error("pulsarix-api: core migrations failed, not starting:", error);
    exit(1);
  }
}

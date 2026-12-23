import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { loadLanguages } from "../core/languages/languages.load";
import { coreMigrations } from "../core/migrations/core";
import type { CoreMongo } from "./db";

// The core database's data, at boot: its migrations, then the languages they
// ship, before the server listens. A failure ends the process (exit 1).
export async function seedLanguagesAtBoot(
  core: CoreMongo,
  exit: (code: number) => never = process.exit,
): Promise<void> {
  try {
    await migrate(dbOf(core), coreMigrations);
    await loadLanguages(core);
  } catch (error) {
    console.error("pulsarix-api: core migrations failed, not starting:", error);
    exit(1);
  }
}

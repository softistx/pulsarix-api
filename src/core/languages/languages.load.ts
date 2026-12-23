import type { CoreMongo } from "../../config/db";
import { ship } from "../../i18n/shipped";

// Reads the languages shipped (not retired), in their order, and ships them.
// An empty read (a database not seeded yet) keeps what the process knows.
export async function loadLanguages(core: Pick<CoreMongo, "db">) {
  const found = await core.db.languages.findMany({
    filter: { retiredAt: null },
    sort: { order: 1, _id: 1 },
  });
  if (found.length === 0) return;
  ship(found.map(({ _id, labels }) => ({ code: _id, labels })));
}

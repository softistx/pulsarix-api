// What other modules and the server may import from notifications.

import type { AppTenancy } from "../../config/db";

type SweptTenancy = Pick<AppTenancy, "eachTenant">;

export { scoped as viewerNotices } from "./notifications.resolver-support";
export { type MembersNotice, notifyMembers } from "./services/notify.service";

// The digest worker opens the database, the mailer and Redis, so it is loaded
// when started: a module importing this surface, or a script printing the
// schema, opens no connection.
export async function startDigestWorker() {
  const { startDigestWorker: start } = await import("./notifications.worker");
  return start();
}

export async function startHandOverWorker(tenancy: SweptTenancy) {
  const { startHandOverWorker: start } = await import("./notifications.worker");
  return start(tenancy);
}

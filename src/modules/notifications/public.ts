// What other modules and the server may import from notifications.

import type { AppTenancy } from "../../config/db";

type SweptTenancy = Pick<AppTenancy, "eachTenant">;

export { requestRecipients } from "./notifications.members";
export { scoped as viewerNotices } from "./notifications.resolver-support";
export {
  type NewRequestNotice,
  recordNewRequest,
} from "./services/new-request.service";
export type { NotificationsMongo } from "./services/notices.service";
export {
  announceNotices,
  type MembersNotice,
  notifyMembers,
  writeMembersNotice,
} from "./services/notify.service";

// The workers open the database, the mailer and Redis, so they are loaded when
// started: a module importing this surface, or a script printing the schema,
// opens no connection.
export async function startNoticeDelivery() {
  const { startNoticeDelivery: start } = await import("./notifications.worker");
  return start();
}

export async function startHandOverWorker(tenancy: SweptTenancy) {
  const { startHandOverWorker: start } = await import("./notifications.worker");
  return start(tenancy);
}

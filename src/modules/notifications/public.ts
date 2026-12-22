// What other modules and the server may import from notifications.

export { latestNotifications } from "./services/latest.service";
export { type MembersNotice, notifyMembers } from "./services/notify.service";

// The digest worker opens the database, the mailer and Redis, so it is loaded
// when started: a module importing this surface, or a script printing the
// schema, opens no connection.
export async function startDigestWorker() {
  const { startDigestWorker: start } = await import("./notifications.worker");
  return start();
}

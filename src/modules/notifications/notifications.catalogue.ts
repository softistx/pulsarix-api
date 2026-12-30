import { defineNotices } from "@softistx/notify";
import type { NotificationKind } from "./notifications.model";

// The ten kinds for the notice centre: in-app is always on. Mail is on for
// all, the unread notices of 15 minutes in one; push for what asks the member
// to act. No kind is sensitive: previews are on.
const mail = { groupWithinMs: 15 * 60_000 };
const acted = {
  locked: ["inApp" as const],
  defaults: { inApp: true, mail: true, push: true },
  mail,
};
const followed = {
  locked: ["inApp" as const],
  defaults: { inApp: true, mail: true, push: false },
  mail,
};

export const noticeCatalogue = defineNotices<NotificationKind>({
  showPreviews: true,
  types: {
    mention: acted,
    assigned: acted,
    watchedChange: followed,
    clientReplied: acted,
    clientResolved: acted,
    clientReopened: acted,
    automation: followed,
    newRequest: acted,
    timeLogged: followed,
    timerRunning: acted,
  },
});

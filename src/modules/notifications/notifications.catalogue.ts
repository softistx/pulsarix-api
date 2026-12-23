import { defineNotices } from "@softistx/notify";
import type { NotificationKind } from "./notifications.model";

// The seven kinds for the notice centre: in-app is always on. Mail is on for
// all; push for what asks the member to act. No kind is sensitive.
const acted = {
  locked: ["inApp" as const],
  defaults: { inApp: true, mail: true, push: true },
};
const followed = {
  locked: ["inApp" as const],
  defaults: { inApp: true, mail: true, push: false },
};

export const noticeCatalogue = defineNotices<NotificationKind>({
  types: {
    mention: acted,
    assigned: acted,
    watchedChange: followed,
    clientReplied: acted,
    clientResolved: acted,
    clientReopened: acted,
    automation: followed,
  },
});

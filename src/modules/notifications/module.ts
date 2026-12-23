import { defineModule } from "@softistx/alxia-modules";
import {
  notifyNotices,
  notifyPreferences,
  notifyPushSubscriptions,
} from "@softistx/notify-mongo";
import { registerActivityRecorded } from "../activity/public";
import { notificationsCodes } from "./notifications.errors";
import notificationsTypeDefs from "./notifications.graphqls" with {
  type: "text",
};
import { notifications } from "./notifications.model";
import { notificationsResolvers } from "./notifications.resolver";
import { recordManyNotifications, recordNotifications } from "./services";

// Every journalled change is turned into notifications inside the transaction
// that wrote it (notifications.rules.ts decides who is told).
registerActivityRecorded(
  (mongo, recorded) => recordNotifications(mongo, recorded),
  (mongo, recorded) => recordManyNotifications(mongo, recorded),
);

// The members' notifications: mentions, assignments and changes to the issues
// they watch. Each is written in the organisation's database with the change,
// then handed to the notice centre in the core database (@softistx/notify),
// which lists it, pushes it and mails it through its queues. Reading and marking one's own needs
// membership only (no permission of its own); the live events are the activity
// module's `notificationReceived` and `notificationsRead`.
export const notificationsModule = defineModule({
  name: "notifications",
  dependsOn: ["access", "organisations", "issues", "comments", "activity"],
  collections: { notifications },
  coreCollections: {
    notifyNotices,
    notifyPreferences,
    notifyPushSubscriptions,
  },
  codes: notificationsCodes,
  typeDefs: [notificationsTypeDefs],
  resolvers: notificationsResolvers as never,
});

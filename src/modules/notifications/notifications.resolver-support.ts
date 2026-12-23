import { realtime } from "../../config/redis";
import { requireMember, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { localeOfRequest } from "../../i18n/locale";
import { NoticesService, type NotificationsMongo } from "./services";

// The viewer's own notices, once the guard let them in: any member has an
// inbox, whatever their role.
export async function scoped(ctx: Context) {
  const { tenant, mongo } = await requireMember(ctx);
  const viewerId = requireViewer(ctx).id;
  // Imported here: loading the schema must not open MongoDB.
  const { coreMongo } = await import("../../config/db");
  const organisationId = tenant._id.toHexString();
  return new NoticesService({
    mongo: mongo as NotificationsMongo,
    core: coreMongo,
    recipient: { iss: organisationId, sub: viewerId },
    words: {
      locale: localeOfRequest(),
      accountsOf: ctx.services.accountsOf,
      profiles: ctx.profiles,
    },
    publishRead: async (unreadCount) => {
      await realtime.channels.notificationsRead.publish({
        organisationId,
        memberId: viewerId,
        unreadCount,
      });
    },
  });
}

import { realtime } from "../../config/redis";
import { requireMember, requireViewer } from "../../core/access";
import { consumeOrRefuse } from "../../core/shared/throttle";
import type { Context } from "../../http/context";
import { localeOfRequest } from "../../i18n/locale";
import type { PushLimits } from "./notifications.limits";
import { NoticesService, type NotificationsMongo } from "./services";

// The viewer's own notices, once the guard let them in: any member has an
// inbox, whatever their role.
// `removal`: taking one's own device off stays possible in a suspended
// organisation (a sign-out does it).
export async function scoped(ctx: Context, { removal = false } = {}) {
  const { tenant, mongo } = await requireMember(
    removal ? { ...ctx, mutating: false } : ctx,
  );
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

// Counts a device recorded against the viewer's account.
export async function throttlePushSubscribe(ctx: Context) {
  // The app hands every limit it has; the kernel's type names only its own.
  const limits = ctx.services.limits as Partial<PushLimits> | undefined;
  const limit = limits?.pushSubscribeAccount;
  if (!limit) return;
  const accountId = requireViewer(ctx).id;
  await consumeOrRefuse(limit, { accountId }, "push-subscribe");
}

// The mutation's input as the centre takes it.
export const subscriptionOf = (input: {
  endpoint: string;
  expirationTime?: number | null | undefined;
  keys: { p256dh: string; auth: string };
  userAgent?: string | null | undefined;
}) => ({
  endpoint: input.endpoint,
  keys: { p256dh: input.keys.p256dh, auth: input.keys.auth },
  ...(typeof input.expirationTime === "number" && {
    expirationTime: input.expirationTime,
  }),
  ...(input.userAgent && { userAgent: input.userAgent }),
});

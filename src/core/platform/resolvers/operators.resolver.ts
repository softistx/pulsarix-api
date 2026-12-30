import { actorOf } from "@softistx/alxia-operators";
import type { Resolvers } from "@/generated/graphql/resolvers";
import { requireViewer } from "../../access";
import { throttleIp } from "../../shared/throttle";
import {
  operatorOfActor,
  organisationOfEntry,
  pictureVersionOfAccount,
} from "../platform.data-loader";
import {
  accountKey,
  answered,
  isSelf,
  requireFreshManager,
  requireOperator,
} from "../platform.resolver-support";

export const operatorsResolvers = {
  Query: {
    operatorRole: (_, __, ctx) =>
      ctx.operators.roleOf(accountKey(requireViewer(ctx).id)),
    operators: async (_, __, ctx) => {
      await requireOperator(ctx, "view");
      return ctx.operators.list();
    },
    operatorInvitations: async (_, __, ctx) => {
      await requireOperator(ctx, "view");
      return ctx.operators.pending();
    },
    platformLog: async (_, args, ctx) => {
      await requireOperator(ctx, "view");
      const { actor, action, tenantId, after, limit } = args;
      return answered(() =>
        ctx.operators.log.page({
          ...(actor && { actor }),
          ...(action && { action }),
          ...(tenantId && { tenantId }),
          ...(after && { after }),
          limit,
        }),
      );
    },
  },
  Mutation: {
    inviteOperator: async (_, { email, role }, ctx) => {
      const { key } = await requireFreshManager(ctx);
      return answered(() => ctx.operators.invite(key, { email, role }));
    },
    resendOperatorInvitation: async (_, { id }, ctx) => {
      const { key } = await requireFreshManager(ctx);
      return answered(() => ctx.operators.resend(key, id));
    },
    revokeOperatorInvitation: async (_, { id }, ctx) => {
      const { key } = await requireFreshManager(ctx);
      return answered(() => ctx.operators.revokeInvitation(key, id));
    },
    acceptOperatorInvitation: async (_, { token }, ctx) => {
      await throttleIp(ctx.services.limits?.acceptOperatorInvitationIp, ctx.ip);
      const viewer = requireViewer(ctx);
      return answered(() =>
        ctx.operators.accept(token, {
          ...accountKey(viewer.id),
          email: viewer.email,
          emailVerified: viewer.emailVerified,
          name: viewer.name,
        }),
      );
    },
    changeOperatorRole: async (_, { id, role }, ctx) => {
      const { key } = await requireFreshManager(ctx);
      return answered(() => ctx.operators.changeRole(key, id, role));
    },
    revokeOperator: async (_, { id }, ctx) => {
      const { key } = await requireFreshManager(ctx);
      return answered(() => ctx.operators.revoke(key, id));
    },
  },
  Operator: {
    actor: (operator) => actorOf(operator),
    accountId: (operator) => operator.subject,
    pictureVersion: (operator, _, ctx) =>
      pictureVersionOfAccount(ctx, operator.subject),
    isSelf: (operator, _, ctx) => isSelf(operator, requireViewer(ctx).id),
  },
  PlatformLogEntry: {
    operator: (entry, _, ctx) => operatorOfActor(ctx, entry.actor),
    organisation: (entry, _, ctx) => organisationOfEntry(ctx, entry),
  },
  PlatformLogTarget: {
    operator: (target, _, ctx) =>
      target.type === "operator" ? operatorOfActor(ctx, target.id) : null,
  },
} satisfies Resolvers;

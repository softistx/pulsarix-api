import { clavixEnv } from "@softistx/alxia-clavix/env";
import {
  actorOf,
  type Operator,
  OperatorError,
  type Permission,
} from "@softistx/alxia-operators";
import type { Context } from "../../http/context";
import { requireViewer } from "../access";
import {
  notOperator,
  operatorForbidden,
  platformRefusal,
} from "./platform.errors";

// The viewer as the operators are keyed: its account at Clavix (the Clavix
// subject is the account's id).
export const accountKey = (subject: string) => ({
  issuer: clavixEnv({ resource: true }).issuer,
  subject,
});

// The guard of every console operation: 401 without a session, 404 for who is
// no operator (the console is not advertised), 403 for a role that may not.
export async function requireOperator(ctx: Context, permission: Permission) {
  const viewer = requireViewer(ctx);
  const key = accountKey(viewer.id);
  try {
    await ctx.operators.require(key, permission);
  } catch (error) {
    if (error instanceof OperatorError && error.code === "FORBIDDEN") {
      throw error.reason === "not-operator"
        ? notOperator()
        : operatorForbidden();
    }
    throw platformRefusal(error);
  }
  return { viewer, key };
}

// Writes on operators and invitations ask for a recent sign-in as well.
export async function requireFreshManager(ctx: Context) {
  const found = await requireOperator(ctx, "manage");
  ctx.services.requireFresh(found.viewer);
  return found;
}

// Runs a call of the package or of the log, its refusals worded.
export async function answered<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw platformRefusal(error);
  }
}

export const isSelf = (operator: Operator, viewerId: string) =>
  actorOf(operator) === actorOf(accountKey(viewerId));

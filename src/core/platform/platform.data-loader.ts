import { pictureVersionOf } from "@softistx/alxia-clavix/picture";
import {
  actorOf,
  type LogEntry,
  type Operator,
} from "@softistx/alxia-operators";
import DataLoader from "dataloader";
import type { Context } from "../../http/context";

// One loader of each per request, so a page of the log reads the operators and
// each organisation once. No cache: a mutation's answer is read after it.
const operators = new WeakMap<Context, DataLoader<string, Operator | null>>();

function operatorsOfRequest(ctx: Context) {
  let loader = operators.get(ctx);
  if (!loader) {
    loader = new DataLoader(
      async (actors: readonly string[]) => {
        const found = new Map(
          (await ctx.operators.list()).map((o) => [actorOf(o), o]),
        );
        return actors.map((actor) => found.get(actor) ?? null);
      },
      { cache: false },
    );
    operators.set(ctx, loader);
  }
  return loader;
}

const pictures = new WeakMap<Context, DataLoader<string, string | null>>();

// The live profiles of a whole list in one call (cached 5 minutes per account).
function picturesOfRequest(ctx: Context) {
  let loader = pictures.get(ctx);
  if (!loader) {
    loader = new DataLoader(
      async (accountIds: readonly string[]) => {
        const live = await ctx.profiles.profiles([...accountIds]);
        return accountIds.map((id) => pictureVersionOf(live.get(id)?.picture));
      },
      { cache: false },
    );
    pictures.set(ctx, loader);
  }
  return loader;
}

export const pictureVersionOfAccount = (ctx: Context, accountId: string) =>
  picturesOfRequest(ctx).load(accountId);

export const operatorOfActor = (ctx: Context, actor: string) =>
  operatorsOfRequest(ctx).load(actor);

export const organisationOfEntry = async (ctx: Context, entry: LogEntry) =>
  entry.tenantId
    ? ((await ctx.operators.organisations.find(entry.tenantId)) ?? null)
    : null;

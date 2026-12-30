import type { PlatformLogFilter } from "./platform.port";

type Values = readonly string[] | string | null | undefined;

export interface PlatformLogArgs {
  actor?: string | null | undefined;
  actors?: readonly string[] | null | undefined;
  action?: string | null | undefined;
  actions?: readonly string[] | null | undefined;
  tenantId?: string | null | undefined;
  tenantIds?: readonly string[] | null | undefined;
}

// The list, when given, wins over the single value; an empty one filters nothing.
const chosen = (list: Values, one: Values) => {
  const values = list ?? one;
  return values?.length ? values : undefined;
};

// The log's filter of `platformLog`'s arguments.
export function logFilterOf(args: PlatformLogArgs): PlatformLogFilter {
  const actor = chosen(args.actors, args.actor);
  const action = chosen(args.actions, args.action);
  const tenantId = chosen(args.tenantIds, args.tenantId);
  return {
    ...(actor !== undefined && { actor }),
    ...(action !== undefined && { action }),
    ...(tenantId !== undefined && { tenantId }),
  };
}

import type { IsMember } from "../issues.types";

// What an issue input can name an account with.
export interface MemberRefs {
  assigneeId?: string | null | undefined;
  fields?:
    | readonly { value?: { personId?: string | null } | null }[]
    | null
    | undefined;
}

// Asks about every account the inputs name before their transaction opens, so
// no membership lookup runs under the project's lock. An account not named (a
// template's assignee) is still asked for when it is checked.
export async function knownMembers(
  isMember: IsMember,
  inputs: readonly MemberRefs[],
): Promise<IsMember> {
  const named = inputs
    .flatMap((input) => [
      input.assigneeId,
      ...(input.fields ?? []).map((field) => field.value?.personId),
    ])
    .filter((id): id is string => Boolean(id));
  const answers = new Map(
    await Promise.all(
      [...new Set(named)].map(async (id) => [id, await isMember(id)] as const),
    ),
  );
  return async (id) => answers.get(id) ?? isMember(id);
}

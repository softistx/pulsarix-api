import { invalid } from "../../../core/shared/errors";

// A page cursor: the group the request was in (u unread, r read) and its id.
// A bare id (an older cursor) is read in the group the request has now.
export const cursorOf = (id: string, unread: boolean) =>
  `${unread ? "u" : "r"}:${id}`;

export function cursorKey(
  after: string | null | undefined,
  position: ReadonlyMap<string, number>,
  size: number,
  unreadNow: (id: string) => boolean,
): { id: string | null; key: number } {
  if (!after) return { id: null, key: -1 };
  const match = /^([ur]):(.+)$/.exec(after);
  const id = match?.[2] ?? after;
  const index = position.get(id);
  if (index === undefined) {
    throw invalid([{ path: "after", code: "validation.errors.invalid" }]);
  }
  const read = match ? match[1] === "r" : !unreadNow(id);
  return { id, key: (read ? size : 0) + index };
}

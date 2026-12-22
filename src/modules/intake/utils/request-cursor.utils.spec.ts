import { describe, expect, test } from "bun:test";
import { cursorKey, cursorOf } from "./request-cursor.utils";

const position = new Map([
  ["a", 0],
  ["b", 1],
]);
const unread = (id: string) => id === "a";

describe("the list cursor", () => {
  test("names the group and the id", () => {
    expect(cursorOf("a", true)).toBe("u:a");
    expect(cursorOf("a", false)).toBe("r:a");
  });
  test("orders the unread group before the read one", () => {
    expect(cursorKey(null, position, 2, unread)).toEqual({ id: null, key: -1 });
    expect(cursorKey("u:b", position, 2, unread)).toEqual({ id: "b", key: 1 });
    expect(cursorKey("r:b", position, 2, unread)).toEqual({ id: "b", key: 3 });
  });
  test("a bare id is read in the group the request has now", () => {
    expect(cursorKey("a", position, 2, unread).key).toBe(0);
    expect(cursorKey("b", position, 2, unread).key).toBe(3);
  });
  test("an unknown id is refused", () => {
    expect(() => cursorKey("z", position, 2, unread)).toThrow();
  });
});

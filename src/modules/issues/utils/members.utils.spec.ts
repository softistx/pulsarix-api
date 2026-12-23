import { expect, test } from "bun:test";
import { knownMembers } from "./members.utils";

test("asks once per account named, then only about the others", async () => {
  const asked: string[] = [];
  const isMember = await knownMembers(
    async (id) => {
      asked.push(id);
      return id !== "gone";
    },
    [
      { assigneeId: "ana", fields: [{ value: { personId: "gone" } }] },
      { assigneeId: "ana", fields: [{ value: null }] },
      { assigneeId: null },
    ],
  );

  expect(asked).toEqual(["ana", "gone"]);
  expect(await isMember("ana")).toBe(true);
  expect(await isMember("gone")).toBe(false);
  expect(await isMember("template")).toBe(true);
  expect(asked).toEqual(["ana", "gone", "template"]);
});

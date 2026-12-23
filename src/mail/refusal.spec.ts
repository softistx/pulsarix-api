import { expect, test } from "bun:test";
import { MailFailure, MailRefused } from "@softistx/mail";
import { unlessRefused } from "./refusal";

const run = async (error: Error) => {
  const lines: string[] = [];
  const done = unlessRefused(
    () => Promise.reject(error),
    (line) => lines.push(line),
    "mail failed",
  );
  return { done, lines };
};

test("a refused mail ends the job and logs its code only", async () => {
  const { done, lines } = await run(
    new MailRefused("no", { transportCode: "EENVELOPE" }),
  );
  await done;
  expect(lines).toEqual(["mail failed (EENVELOPE)"]);
});

test("a failed mail is thrown for the queue to retry", async () => {
  const failure = new MailFailure("down", { transportCode: "ETIMEDOUT" });
  const { done } = await run(failure);
  await expect(done).rejects.toBe(failure);
});

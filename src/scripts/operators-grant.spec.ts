import { describe, expect, test } from "bun:test";
import { authApp, proveEmail, signedUp } from "~/auth";

const kit = authApp();

const grant = async (...args: string[]) => {
  const run = Bun.spawn(
    ["bun", new URL("./operators-grant.ts", import.meta.url).pathname, ...args],
    { env: { ...process.env }, stdout: "pipe", stderr: "pipe" },
  );
  return { code: await run.exited };
};

const roleOf = async (token: string) =>
  (
    await kit
      .client(token)
      .call<{ operatorRole: string | null }>(`{ operatorRole }`)
  ).operatorRole;

describe("operators:grant", () => {
  test("makes a proven account an operator, and refuses the others", async () => {
    const account = await signedUp(kit);
    expect((await grant()).code).toBe(2);
    expect((await grant("--email", account.email)).code).toBe(1);
    expect(await roleOf(account.token)).toBeNull();
    await proveEmail(kit, account.email);
    expect((await grant("--email", account.email)).code).toBe(0);
    expect(await roleOf(account.token)).toBe("owner");
  }, 60_000);
});

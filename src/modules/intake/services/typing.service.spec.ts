import { describe, expect, test } from "bun:test";
import { Decline, world } from "~/requests";
import { TYPING_MS } from "./typing.service";

const Typing = `mutation($id: ID!, $projectId: ID!) {
  typingToClientReporter(id: $id, projectId: $projectId)
}`;
const type = (w: Awaited<ReturnType<typeof world>>, id: string) =>
  w.kit.asOwner.call<{ typingToClientReporter: boolean }>(Typing, { id });

describe("typing to a reporter", () => {
  test("reaches the reporter's stream, once per throttle window, and lapses", async () => {
    const w = await world();
    const a = await w.file("ada");
    await w.file("bob");
    const ada = await w.stream("ada");
    const bob = await w.stream("bob");
    await ada.next("unread");
    await bob.next("unread");
    const before = Date.now();
    expect((await type(w, a)).typingToClientReporter).toBe(true);
    const frame = await ada.next("typing");
    expect(frame).toMatchObject({
      id: a,
      typist: { name: "North Star", isOrganisation: true },
    });
    const expiresAt = Date.parse(frame?.["expiresAt"] as string);
    expect(expiresAt - before).toBeGreaterThanOrEqual(TYPING_MS - 50);
    expect(expiresAt - before).toBeLessThanOrEqual(TYPING_MS + 2_000);
    // A second call inside the throttle window sends nothing.
    expect((await type(w, a)).typingToClientReporter).toBe(false);
    expect(bob.events.some((e) => e.event === "typing")).toBe(false);
    await ada.close();
    await bob.close();
  });

  test("a declined request, or one without an identified reporter, has nobody to tell", async () => {
    const w = await world();
    const a = await w.file("ada");
    await w.kit.asOwner.call(Decline, { id: a, reason: "No" });
    expect((await type(w, a)).typingToClientReporter).toBe(false);
  });

  test("a request of another project is refused", async () => {
    const w = await world();
    const a = await w.file("ada");
    const response = await w.kit.asOwner
      .call(Typing, { id: a, projectId: "000000000000000000000000" })
      .then(() => null)
      .catch((error: unknown) => error);
    expect(response).not.toBeNull();
  });
});

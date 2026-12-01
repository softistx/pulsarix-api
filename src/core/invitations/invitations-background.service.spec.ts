import { describe, expect, spyOn, test } from "bun:test";
import { createMemoryMailer, type Mailer } from "@softistx/mail";
import { authApp, ownerWithOrganisation, uniqueEmail } from "~/auth";
import { Invite } from "~/invitations";

const Resend = `mutation($id: ID!) { resendInvitation(id: $id) { id } }`;

describe("invitation mail: prepared in the request, sent after it", () => {
  test("a send that fails is logged once and the invitation still answers", async () => {
    const log = spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const memory = createMemoryMailer();
      const kit = authApp({
        mailer: {
          ...memory,
          send: async () => {
            throw new Error("smtp down");
          },
        } as unknown as Mailer,
      });
      const { owner, organisation } = await ownerWithOrganisation(kit);
      await kit.settled();
      const asOwner = kit.client(owner.token, {
        organisation: organisation.id,
      });
      const answer = await asOwner.attempt<{
        inviteMember: { status: string };
      }>(Invite, {
        input: { email: uniqueEmail("ada"), name: "Ada", role: "member" },
      });
      await kit.settled();
      expect(answer.data?.inviteMember.status).toBe("PENDING");
      const lines = log.mock.calls
        .map((call) => String(call[0]))
        .filter((line) =>
          line.includes("an invitation failed in the background"),
        );
      expect(lines).toHaveLength(1);
    } finally {
      log.mockRestore();
    }
  });

  test("each mail carries a stable key; a resend, a new token, another one", async () => {
    const kit = authApp();
    const { owner, organisation } = await ownerWithOrganisation(kit);
    const asOwner = kit.client(owner.token, { organisation: organisation.id });
    const email = uniqueEmail("ada");
    const invited = await asOwner.call<{ inviteMember: { id: string } }>(
      Invite,
      { input: { email, name: "Ada", role: "member" } },
    );
    await kit.settled();
    const keyOf = () =>
      kit.outbox.sent.findLast((mail) =>
        JSON.stringify(mail.to).includes(email),
      )?.idempotencyKey;
    const first = keyOf();
    expect(first).toStartWith(`invitation/${invited.inviteMember.id}/`);
    kit.clock.advance(60_000);
    await asOwner.call(Resend, { id: invited.inviteMember.id });
    await kit.settled();
    const second = keyOf();
    expect(second).toStartWith(`invitation/${invited.inviteMember.id}/`);
    expect(second).not.toBe(first);
  });
});

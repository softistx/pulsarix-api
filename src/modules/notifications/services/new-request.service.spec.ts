import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { goodReport, intakeKit } from "~/intake";
import { List, type Listed, rowsOf } from "~/notifications";

const Words = `query { notices {
  edges { node { type title body href issueId issueKey issueTitle reportId } }
} }`;

interface Worded {
  notices: { edges: { node: Record<string, string | null> }[] };
}

// An organisation with a widget key, an admin and a plain member.
async function team() {
  const kit = await intakeKit();
  const { organisation, owner, asOwner, project } = kit;
  const join = (role: "admin" | "member") =>
    memberWith(kit.kit, organisation.id, owner.token, role);
  const admin = await join("admin");
  const member = await join("member");
  const as = (token: string) =>
    kit.kit.client(token, { organisation: organisation.id });
  const inbox = async (token: string) =>
    rowsOf(await as(token).call<Listed>(List));
  const lead = (leadId: string) =>
    asOwner.call(
      `mutation($id: ID!, $input: UpdateProjectInput!) { updateProject(id: $id, input: $input) { id } }`,
      { id: project.id, input: { leadId } },
    );
  return { ...kit, admin, member, as, inbox, lead };
}

describe("a new request is told to the team", () => {
  test("without a lead, the owners and admins hear of it, not a member", async () => {
    const t = await team();

    const { body } = await t.submit(
      goodReport({ email: "reporter@client.test" }),
    );
    const sent = body?.data as { submitClientReport: { reportId: string } };
    const { reportId } = sent.submitClientReport;

    const { notices } = await t.as(t.admin.token).call<Worded>(Words);
    expect(notices.edges.map((edge) => edge.node)).toEqual([
      {
        type: "newRequest",
        title: `New request #${reportId.slice(-6).toUpperCase()} in Alpha`,
        body: "The save button does nothing",
        href: `/requests/${reportId}`,
        issueId: null,
        issueKey: null,
        issueTitle: null,
        reportId,
      },
    ]);
    expect(await t.inbox(t.owner.token)).toHaveLength(1);
    expect(await t.inbox(t.member.token)).toHaveLength(0);
  });

  test("the project's lead alone hears of it", async () => {
    const t = await team();
    await t.lead(t.member.id);

    await t.submit();

    expect(await t.inbox(t.member.token)).toHaveLength(1);
    expect(await t.inbox(t.owner.token)).toHaveLength(0);
    expect(await t.inbox(t.admin.token)).toHaveLength(0);
  });

  test("a request the anti-spam refused tells nobody", async () => {
    const t = await team();

    await t.submit(goodReport({ website: "https://spam.test" }));
    await t.submit(goodReport({ filledInMs: 10 }));

    expect(await t.inbox(t.owner.token)).toHaveLength(0);
  });
});

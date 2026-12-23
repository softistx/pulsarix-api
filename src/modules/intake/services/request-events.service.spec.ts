import { describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { codeOf } from "~/http";
import { Decline, world } from "~/requests";
import type { LiveProfiles } from "../../../core/auth/live-profile";
import type { LiveProfile } from "../../../core/auth/profile";

const UpdateIssue = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) { id }
}`;

interface Who {
  name: string;
  avatarUrl: string | null;
  isOrganisation: boolean;
}
interface Item {
  __typename: string;
  kind?: string;
  state?: string | null;
  reason?: string | null;
  at: string;
  handler?: Who;
}
interface Detail {
  request: { handler: Who; timeline: Item[] };
}

const Events = `query($id: ID!) {
  clientReport(id: $id) {
    events { id kind at state reason handler { name avatarUrl isOrganisation } }
  }
}`;
interface Staff {
  clientReport: { events: Item[] };
}

const full = (part: Partial<LiveProfile>): LiveProfile => ({
  name: null,
  givenName: null,
  familyName: null,
  locale: null,
  picture: null,
  ...part,
});
// Clavix as a spec sees it: the profiles it knows, by account.
const profilesOf = (known: Map<string, LiveProfile>): LiveProfiles => ({
  profile: async (sub) => known.get(sub) ?? null,
  profiles: async (subs) =>
    new Map(
      subs.flatMap((sub) => (known.has(sub) ? [[sub, known.get(sub)]] : [])),
    ) as Map<string, LiveProfile>,
  forgetProfile: () => {},
});

const detail = async (
  w: Awaited<ReturnType<typeof world>>,
  id: string,
  sub = "ada",
) => ((await w.data(sub, "request", { id })) as unknown as Detail).request;
const eventsOf = (items: Item[]) =>
  items.filter((item) => item.__typename === "RequestEvent");

describe("the system events and the handler of a request", () => {
  test("a request nobody handles has the organisation as its handler", async () => {
    const w = await world();
    const request = await detail(w, await w.file("ada"));
    expect(request.handler.isOrganisation).toBe(true);
    expect(request.handler.avatarUrl).toBeNull();
    expect(request.handler.name).toBe("North Star");
    expect(eventsOf(request.timeline)).toEqual([]);
  });

  test("accepting, resolving and reopening are events, interleaved oldest first", async () => {
    const w = await world();
    const id = await w.file("ada");
    await w.accept(id);
    await w.data("ada", "resolveRequest", { id });
    await w.data("ada", "reopenRequest", { id });
    const request = await detail(w, id);
    const events = eventsOf(request.timeline);
    expect(events[0]).toMatchObject({ kind: "HANDLED" });
    expect(events.map((e) => e.state).filter(Boolean)).toEqual(
      expect.arrayContaining(["RESOLVED", "REOPENED"]),
    );
    const times = request.timeline.map((item) => Date.parse(item.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  test("a handler is a first name and a picture, never a family name or an e-mail", async () => {
    const known = new Map<string, LiveProfile>();
    const w = await world({ profiles: profilesOf(known) });
    const member = w.kit.owner.id;
    known.set(
      member,
      full({
        name: "Grace Hopper",
        givenName: "Grace",
        familyName: "Hopper",
        picture: "https://clavix.test/grace.png",
      }),
    );
    const id = await w.file("ada");
    const issueId = await w.accept(id);
    await w.kit.asOwner.call(UpdateIssue, {
      id: issueId,
      input: { assigneeId: member },
    });
    const { response, body } = await w.as("ada", "request", { id });
    expect(response.status).toBe(200);
    const text = JSON.stringify(body);
    expect(text).not.toContain("Hopper");
    expect(text).not.toMatch(/@/);
    const { request } = (body as unknown as { data: Detail }).data;
    expect(request.handler).toMatchObject({
      name: "Grace",
      isOrganisation: false,
    });
    expect(request.handler.avatarUrl).toMatch(
      new RegExp(`^/public/requests/${id}/handler-avatar\\?v=\\d+$`),
    );
    expect(text).not.toContain(member);
    expect(
      eventsOf(request.timeline).some(
        (e) => e.kind === "HANDLED" && e.handler?.name === "Grace",
      ),
    ).toBe(true);
    const list = await w.data("ada", "myRequests", { first: 10 });
    expect(JSON.stringify(list)).toContain('"name":"Grace"');
  });

  test("a handler Clavix cannot name is the organisation", async () => {
    const w = await world({ profiles: profilesOf(new Map()) });
    const id = await w.file("ada");
    const issueId = await w.accept(id);
    await w.kit.asOwner.call(UpdateIssue, {
      id: issueId,
      input: { assigneeId: w.kit.owner.id },
    });
    expect((await detail(w, id)).handler.isOrganisation).toBe(true);
  });

  test("a declined request carries its reason", async () => {
    const w = await world();
    const id = await w.file("ada");
    await w.kit.asOwner.call(Decline, { id, reason: "Out of scope" });
    const declined = eventsOf((await detail(w, id)).timeline).find(
      (e) => e.state === "DECLINED",
    );
    expect(declined?.reason).toBe("Out of scope");
  });

  test("members read the same events as the reporter", async () => {
    const w = await world();
    const resolved = await w.file("ada");
    await w.accept(resolved);
    await w.data("ada", "resolveRequest", { id: resolved });
    await w.data("ada", "reopenRequest", { id: resolved });
    const declined = await w.file("ada");
    await w.kit.asOwner.call(Decline, { id: declined, reason: "Out of scope" });
    for (const id of [resolved, declined]) {
      const { clientReport } = await w.kit.asOwner.call<Staff>(Events, { id });
      const told = eventsOf((await detail(w, id)).timeline);
      expect(told.length).toBeGreaterThan(0);
      expect(clientReport.events).toHaveLength(told.length);
      for (const [i, { __typename, ...event }] of told.entries()) {
        expect(clientReport.events[i]).toMatchObject(event);
      }
    }
  });

  test("a viewer does not reach a request's events", async () => {
    const w = await world();
    const id = await w.file("ada");
    const viewer = await memberWith(
      w.kit.kit,
      w.kit.organisation.id,
      w.kit.owner.token,
      "viewer",
    );
    const asViewer = w.kit.kit.client(viewer.token, {
      organisation: w.kit.organisation.id,
    });
    expect(codeOf(await asViewer.attempt(Events, { id }))).toBe(
      "auth.errors.forbidden",
    );
  });
});

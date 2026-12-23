import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { setup as liveSetup, Notifications } from "~/activity";
import {
  attach,
  kit,
  List,
  onePagePdf,
  read,
  setup,
  startStore,
  stopStore,
  upload,
  type World,
} from "~/attachments";
import { codeOf } from "~/http";
import { enrol, RequireSecondFactor } from "~/second-factor";
import { coreMongo } from "../../config/db";
import { idOrInvalid } from "../shared/ids";

const Refused = "auth.errors.second-factor-required";
const Issues = `query($projectId: ID!) { issues(projectId: $projectId) { nodes { id } } }`;
const Search = `{ search(query: "issue") { issues { id } } }`;

let world: World;
let attachment: string;

beforeAll(async () => {
  await startStore();
  world = await setup();
  const { owner, issue } = world;
  const bytes = onePagePdf();
  attachment = (await attach(world, owner.token, "issue", issue.id, bytes)).key;
  await enrol(kit, owner);
  await world.asOwner.call(RequireSecondFactor, { required: true });
}, 60_000);
afterAll(stopStore, 60_000);

const bodyCode = async (response: Response) => {
  const body = (await response.json()) as Parameters<typeof codeOf>[0];
  return [response.status, codeOf(body)];
};

describe("a member without the second factor an organisation requires", () => {
  test("is refused the file routes", async () => {
    const { member, issue } = world;
    const { token } = member;
    const put = await upload(world, token, "issue", issue.id, onePagePdf());
    expect(await bodyCode(put)).toEqual([403, Refused]);
    for (const path of [
      `/media/attachments/${attachment}`,
      `/media/report-files/${crypto.randomUUID()}/full`,
    ]) {
      const answer = await read(world, token, path);
      expect(await bodyCode(answer)).toEqual([403, Refused]);
    }
  });

  test("is refused the attachments, issues and search queries", async () => {
    const { as, member, issue, asOwner } = world;
    const asMember = as(member.token);
    const { issue: found } = await asOwner.call<{
      issue: { projectId: string };
    }>(`{ issue(key: "ABC-1") { projectId } }`);
    for (const [query, variables] of [
      [List, { ownerType: "issue", ownerId: issue.id }],
      [Issues, { projectId: found.projectId }],
      [Search, {}],
    ] as const) {
      expect(codeOf(await asMember.attempt(query, variables))).toBe(Refused);
      expect((await asOwner.attempt(query, variables)).errors).toBeUndefined();
    }
  });

  test("is refused a subscription at its opening", async () => {
    const live = await liveSetup(kit);
    await enrol(kit, live.owner);
    await live.asOwner.call(RequireSecondFactor, { required: true });
    const stream = await live.live(live.member.token)(Notifications);
    expect(codeOf((await stream.next()) ?? {})).toBe(Refused);
    await stream.close();
  });
});

describe("setting the requirement to the value it already has", () => {
  test("changes nothing", async () => {
    const { asOwner, organisation } = world;
    const stored = () =>
      coreMongo.db.organisations.findById(
        idOrInvalid(organisation.id, "organisationId"),
      );
    for (const required of [true, false]) {
      await asOwner.call(RequireSecondFactor, { required });
      const before = await stored();
      const { setSecondFactorRequired: again } = await asOwner.call<{
        setSecondFactorRequired: { requireSecondFactor: boolean };
      }>(RequireSecondFactor, { required });
      expect(again.requireSecondFactor).toBe(required);
      expect((await stored())?.version).toBe(before?.version);
    }
  });
});

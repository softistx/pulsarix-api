import { afterEach, describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { delivering } from "~/delivery";
import {
  AddComment,
  MarkRead,
  mention,
  setup,
  UpdateIssue,
} from "~/notifications";
import { coreMongo, tenancy } from "../../../config/db";
import {
  CLAIM_LEASE_MS,
  type NotificationsMongo,
  SWEEP_AFTER_MS,
  sweepHandOvers,
} from ".";

const kit = authApp();
const MINUTE = 60_000;
const AFTER_WINDOW = 16 * MINUTE;

let restore = () => {};
afterEach(() => restore());

// A team whose notices leave through fakes, with ada told by `tell`.
async function team() {
  const out = delivering(kit);
  restore = out.restore;
  const t = await setup(kit);
  const tell = async (title = "Fix the login") => {
    const created = await t.issue(title);
    await t.asOwner.call(AddComment, {
      issueId: created.id,
      input: { body: mention(t.ada.id) },
    });
    return created;
  };
  const recipient = { iss: t.organisation.id, sub: t.ada.id };
  const mails = () => out.mail.sent.filter((sent) => sent.to === t.ada.email);
  return { out, t, tell, recipient, mails };
}

describe("the notification mails", () => {
  test("the window mails the unread notices once, escaped, naming the organisation in the link", async () => {
    const { out, t, tell, mails } = await team();
    const read = await tell("Read already");
    const [first] = await t.inbox(t.ada.token);
    const open = await tell("Fix the <login>");
    const other = await t.issue("Other");
    await t.asOwner.call(UpdateIssue, {
      id: other.id,
      input: { assigneeId: t.ada.id },
    });
    await t.as(t.ada.token).call(MarkRead, { ids: [first?.id] });
    expect(mails()).toHaveLength(0);

    await out.advance(AFTER_WINDOW);
    expect(mails()).toHaveLength(1);
    const [mail] = mails();
    expect(mail?.text).toContain(open.key);
    expect(mail?.text).toContain(other.key);
    expect(mail?.text).not.toContain(read.key);
    expect(mail?.html).toContain("Fix the &lt;login&gt;");
    expect(mail?.html).not.toContain("<login>");
    expect(mail?.text).toContain(`?org=${t.organisation.id}`);
  });

  test("nothing is mailed when all were read", async () => {
    const { out, t, tell, mails } = await team();
    await tell();
    await t.as(t.ada.token).call(`mutation { markNoticesRead }`);
    await out.advance(AFTER_WINDOW);
    expect(mails()).toHaveLength(0);
  });

  test("a kind with its mail off is not mailed", async () => {
    const { out, tell, recipient, mails } = await team();
    await out.centre.preferences.update(recipient, {
      value: { mention: { mail: false } },
    });
    await tell();
    await out.advance(AFTER_WINDOW);
    expect(mails()).toHaveLength(0);
  });

  test("a daily digest waits for its hour", async () => {
    const { out, tell, recipient, mails } = await team();
    const hour = new Date(Date.now() + 3 * 60 * MINUTE)
      .toISOString()
      .slice(11, 16);
    await out.centre.preferences.update(recipient, {
      mailDigest: { hour, timeZone: "UTC" },
    });
    await tell();
    await out.advance(AFTER_WINDOW);
    expect(mails()).toHaveLength(0);
    await out.advance(3 * 60 * MINUTE);
    expect(mails()).toHaveLength(1);
  });

  test("a French recipient is written to in French", async () => {
    const { out, t, tell, mails } = await team();
    out.locales.set(t.ada.id, "fr");
    await tell();
    await out.advance(AFTER_WINDOW);
    expect(mails()[0]?.subject).toContain("vous a mentionné");
  });

  test("a member who left gets neither mail nor push", async () => {
    const { out, t, tell, recipient, mails } = await team();
    await out.centre.preferences.update(recipient, {
      mailDigest: null,
    });
    await tell();
    await t.asOwner.call(`mutation($id: ID!) { removeMember(id: $id) }`, {
      id: t.ada.id,
    });
    await out.advance(AFTER_WINDOW);
    expect(mails()).toHaveLength(0);
    expect(out.pushes.sent).toHaveLength(0);
  });

  test("the sweep queues again what a failed enqueue lost", async () => {
    const { out, t, tell, recipient, mails } = await team();
    out.failing.next = true;
    await tell();
    // Listed at once, delivered by the sweep.
    expect(await coreMongo.db.notifyNotices.count(recipient)).toBe(1);
    const mongo = (await tenancy.databaseOf(
      t.organisation.id,
    )) as unknown as NotificationsMongo;
    await sweepHandOvers(
      { core: coreMongo, mongo, organisationId: t.organisation.id },
      new Date(Date.now() + CLAIM_LEASE_MS + SWEEP_AFTER_MS + MINUTE),
    );
    expect(await coreMongo.db.notifyNotices.count(recipient)).toBe(1);
    await out.advance(AFTER_WINDOW);
    expect(mails()).toHaveLength(1);
  });
});

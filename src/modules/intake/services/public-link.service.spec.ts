import { describe, expect, test } from "bun:test";
import { codeOfBody, goodReport } from "~/intake";
import { Archive } from "~/projects";
import {
  challengeOf,
  linkKit,
  linkOp,
  sendThrough,
  setLink,
} from "~/public-link";
import { formsOf } from "~/widget-forms";
import { publicCaptcha, sharedReplayStore } from "../intake.captcha";

const pageOf = async (at: Awaited<ReturnType<typeof linkKit>>) =>
  (await linkOp(at.kit, "publicFormLink", { key: at.link.key })).body?.data?.[
    "publicFormLink"
  ] as { open: boolean; form: unknown; projectName: string };

const stored = async (at: Awaited<ReturnType<typeof linkKit>>) =>
  (
    await at.kit.asOwner.call<{ clientReports: { nodes: unknown[] } }>(
      `{ clientReports { nodes { id } } }`,
    )
  ).clientReports.nodes.length;

const sentBy = (answer: Awaited<ReturnType<typeof sendThrough>>) =>
  answer.body?.data?.["submitPublicForm"] as { reportId: string } | undefined;

describe("a form's public link", () => {
  test("shows the form and files a request with a solved captcha", async () => {
    const at = await linkKit();
    expect(at.link.key).toMatch(/^fl_live_[A-Za-z0-9_-]{32}$/);
    expect(await pageOf(at)).toMatchObject({
      open: true,
      projectName: "Alpha",
      form: { formVersionId: at.form.published.id },
    });
    const sent = await sendThrough(at, { email: "jo@example.com" });
    expect(sent.body?.errors).toBeUndefined();
    expect(sentBy(sent)).toMatchObject({ tracking: true });
    expect(await stored(at)).toBe(1);
    await at.kit.intake.settled();
    expect(at.kit.mailer.sent.at(-1)?.text).toMatch(/\/track\//);
  });

  test("is unknown to every widget call, and a widget key to every link call", async () => {
    const at = await linkKit();
    const { kit, link } = at;
    for (const answer of [
      await kit.config({}, link.key),
      await kit.submit(goodReport(), {}, link.key),
      await kit.op("widgetForm", { publicKey: link.key }),
    ]) {
      expect(answer.response.status).toBe(404);
      expect(codeOfBody(answer.body)).toBe("intake.errors.unknown-key");
    }
    const captcha = await challengeOf(kit, link.key);
    const input = goodReport({ formVersionId: at.form.published.id });
    const key = kit.key.publicKey;
    for (const answer of [
      await linkOp(kit, "publicFormLink", { key }),
      await linkOp(kit, "publicFormChallenge", { key }),
      await linkOp(kit, "submitPublicForm", { key, input, captcha }),
    ]) {
      expect(answer.status).toBe(404);
      expect(codeOfBody(answer.body)).toBe("intake.errors.unknown-key");
    }
    expect(await stored(at)).toBe(0);
  });

  test("is for the UI server only: a browser's Origin is refused", async () => {
    const { kit, link } = await linkKit();
    const answer = await linkOp(
      kit,
      "publicFormLink",
      { key: link.key },
      { origin: kit.site },
    );
    expect(answer.status).toBe(403);
  });

  test("refuses a captcha of another link, and a replayed one", async () => {
    const at = await linkKit();
    const second = await formsOf(at.kit).published("Other");
    const other = await setLink(at.kit, second.id);
    const foreign = await challengeOf(at.kit, other.key);
    const refused = await sendThrough(at, {}, foreign);
    expect(codeOfBody(refused.body)).toBe("intake.errors.captcha-refused");
    const own = await challengeOf(at.kit, at.link.key);
    expect((await sendThrough(at, {}, own)).body?.errors).toBeUndefined();
    const replayed = await sendThrough(at, {}, own);
    expect(codeOfBody(replayed.body)).toBe("intake.errors.captcha-refused");
    expect(await stored(at)).toBe(1);
  });

  test("files nothing when the replay store is down", async () => {
    const at = await linkKit({
      captcha: publicCaptcha({
        secret: "c".repeat(64),
        store: sharedReplayStore(undefined),
        difficulty: 0,
      }),
    });
    const refused = await sendThrough(at);
    expect(refused.status).toBe(503);
    expect(codeOfBody(refused.body)).toBe("intake.errors.unavailable");
    expect(await stored(at)).toBe(0);
  });

  test("keeps the captcha when the input is refused, and decoys a filled honeypot", async () => {
    const at = await linkKit();
    const captcha = await challengeOf(at.kit, at.link.key);
    const fast = await sendThrough(at, { filledInMs: 100 }, captcha);
    expect(codeOfBody(fast.body)).toBe("intake.errors.too-fast");
    const unversioned = await sendThrough(
      at,
      { formVersionId: undefined },
      captcha,
    );
    expect(unversioned.body?.errors).toBeDefined();
    const bot = await sendThrough(at, { website: "x" }, captcha);
    expect(sentBy(bot)?.reportId).toBeDefined();
    expect(await stored(at)).toBe(0);
    expect((await sendThrough(at, {}, captcha)).body?.errors).toBeUndefined();
  });

  test("turned off or renewed, takes nothing", async () => {
    const at = await linkKit();
    await setLink(at.kit, at.form.id, false);
    expect(await pageOf(at)).toMatchObject({ open: false, form: null });
    expect(codeOfBody((await sendThrough(at)).body)).toBe(
      "intake.errors.key-disabled",
    );
    await setLink(at.kit, at.form.id, true);
    await at.kit.asOwner.call(
      `mutation($projectId: ID!, $formId: ID!) { unlinkForm(projectId: $projectId, formId: $formId) }`,
      { projectId: at.kit.project.id, formId: at.form.id },
    );
    expect(await pageOf(at)).toMatchObject({ open: false, form: null });
    expect(codeOfBody((await sendThrough(at)).body)).toBe(
      "intake.errors.key-disabled",
    );
    expect(await stored(at)).toBe(0);
  });

  test("closes with its project", async () => {
    const at = await linkKit();
    await at.kit.asOwner.call(Archive, { id: at.kit.project.id });
    expect(await pageOf(at)).toMatchObject({ open: false, form: null });
    expect(codeOfBody((await sendThrough(at)).body)).toBe(
      "intake.errors.key-disabled",
    );
  });

  test("counts the address before reading the key", async () => {
    const at = await linkKit();
    const answers = [];
    for (let i = 0; i < 12; i++) answers.push(await sendThrough(at));
    expect(answers.map((one) => one.status)).toContain(429);
  });
});

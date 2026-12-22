import { describe, expect, test } from "bun:test";
import { computeOperationCost } from "@softistx/graxia";
import { parse } from "graphql";
import { ObjectId } from "mongodb";
import { createField, custom } from "~/form-sending";
import { goodReport } from "~/intake";
import { world } from "~/requests";
import { formsOf, giveForm } from "~/widget-forms";
import { tenancy } from "../../../config/db";
import { clientHeader } from "../../../http/csrf";
import { persistedOperations } from "../graphql/public.operations";
import { publicSchema } from "../graphql/public.schema";
import { eraseSettled, RETENTION_DAYS } from "./retention.service";

type Mongo = Parameters<typeof eraseSettled>[0];
type Entry = { fieldId: string; text: string | null; date: string | null };

// A signed-in reporter's request: a typed answer, a hidden one the host
// supplied and a hidden one the reporter typed.
async function sent() {
  const w = await world();
  const { kit } = w;
  const fields = [
    await createField(kit, "Order", "text"),
    await createField(kit, "Plan", "text"),
    await createField(kit, "Due", "date"),
  ];
  const [order, plan, due] = fields.map((field) => field.id);
  const form = await formsOf(kit).published(
    "Report",
    custom("order", order as string),
    custom("plan", plan as string, { hidden: true, hostKey: "plan" }),
    custom("due", due as string, { hidden: true, hostKey: "due" }),
  );
  await giveForm(kit, form.id);
  const form3 = {
    formVersionId: form.published.id,
    answers: [
      { fieldId: "order", text: "A-1" },
      { fieldId: "plan", text: "secret-plan" },
      { fieldId: "due", date: "2026-03-04", fromHost: false },
    ],
  };
  const id = await w.file("alice", form3);
  // The same from a visitor, whose mail holds a tracking link.
  w.clearIp();
  await kit.submit(goodReport({ ...form3, email: "r@client.test" }));
  await kit.intake.settled();
  const token = kit.mailer.sent.at(-1)?.text.match(/\/track\/(\S+)/)?.[1];
  const mine = async () =>
    (await w.data("alice", "requestAnswers", { id }))[
      "requestAnswers"
    ] as unknown as Entry[];
  const tracked = async () => {
    const { response, body } = await kit.op(
      "trackingAnswers",
      { token },
      { origin: null, [clientHeader]: "pulsarix-ui" },
    );
    return { response, answers: body?.data?.["trackingAnswers"] as Entry[] };
  };
  const stored = async () => {
    const mongo = (await tenancy.databaseOf(
      kit.organisation.id,
    )) as unknown as Mongo;
    return {
      mongo,
      report: await mongo.db.clientReports.findById(new ObjectId(id)),
    };
  };
  return { w, id, mine, tracked, stored };
}

describe("the answers as the reporter reads them", () => {
  test("leaves out what the host supplied to a hidden field", async () => {
    const { w, id, mine, tracked } = await sent();
    const answers = await mine();
    expect(answers.map((a) => a.fieldId)).toEqual(["title", "order", "due"]);
    expect(answers[2]?.date).toBe("2026-03-04T00:00:00.000Z");
    expect((await tracked()).answers).toEqual(answers);
    expect(JSON.stringify(answers)).not.toContain("secret-plan");
    const other = await w.as("bob", "requestAnswers", { id });
    expect(other.body?.errors).toBeDefined();
  });

  test("goes with the reporter's erasure", async () => {
    const { w, stored } = await sent();
    await w.data("alice", "eraseMyData", {});
    expect((await stored()).report?.form).toBeNull();
  });

  test("is kept by the retention, as the description is", async () => {
    const { stored } = await sent();
    const { mongo, report } = await stored();
    const now = new Date();
    const past = new Date(now.getTime() - (RETENTION_DAYS + 1) * 86_400_000);
    await mongo.db.clientReports.update(report?._id as ObjectId, {
      state: "declined",
      decidedAt: past,
    });
    expect(await eraseSettled(mongo, now)).toBe(1);
    const kept = (await stored()).report;
    expect(kept?.email).toBeNull();
    expect(kept?.form?.answers).toHaveLength(4);
  });

  test("an empty list for a request sent without a form", async () => {
    const w = await world();
    const id = await w.file("alice");
    const data = await w.data("alice", "requestAnswers", { id });
    expect(data["requestAnswers"]).toEqual([] as never);
  });

  test("their full selection stays within the cost limit", () => {
    for (const operation of ["requestAnswers", "trackingAnswers"] as const) {
      const total = computeOperationCost({
        schema: publicSchema(),
        document: parse(persistedOperations[operation]),
      });
      expect(total).toBeLessThanOrEqual(5_000);
    }
  });
});

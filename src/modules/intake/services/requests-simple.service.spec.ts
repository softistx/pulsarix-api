import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { codeOf } from "~/http";
import { type world as World, world } from "~/requests";
import { formsOf, giveForm } from "~/widget-forms";

const Read = `query($id: ID!) {
  clientReport(id: $id) {
    state publicState issueId form { formId name processing }
  }
}`;
const AcceptAlone = `mutation($id: ID!, $projectId: ID!) {
  acceptClientReportWithoutIssue(id: $id, projectId: $projectId) { state publicState issueId }
}`;
const Complete = `mutation($id: ID!, $projectId: ID!) {
  completeClientReport(id: $id, projectId: $projectId) { state publicState issueId }
}`;
const Processing = `mutation($id: ID!, $processing: FormProcessing!) {
  setFormProcessing(id: $id, processing: $processing) { processing }
}`;
const Decline = `mutation($id: ID!, $reason: String!, $projectId: ID!) {
  declineClientReport(id: $id, reason: $reason, projectId: $projectId) { state publicState }
}`;

type Read = {
  clientReport: { state: string; publicState: string; issueId: string | null };
};

// A reporter's request sent with a form handled without tickets.
async function simple() {
  const w = await world();
  const form = await formsOf(w.kit).published("Ask");
  const process = (processing: "ticket" | "request") =>
    w.kit.asOwner.call(Processing, { id: form.id, processing });
  await process("request");
  await giveForm(w.kit, form.id);
  const send = (extra: Record<string, unknown> = {}) =>
    w.file("ada", { formVersionId: form.published.id, ...extra });
  return { w, form, process, send };
}

type Kit = Awaited<ReturnType<typeof World>>;
const read = async (w: Kit, id: string) =>
  (await w.kit.asOwner.call<Read>(Read, { id })).clientReport;
const act = (w: Kit, mutation: string, id: string, extra = {}) =>
  w.kit.asOwner.attempt(mutation, {
    id,
    projectId: w.kit.project.id,
    ...extra,
  });

describe("SimpleRequests", () => {
  test("accepts then completes a request without any issue", async () => {
    const { w, form, send } = await simple();
    const id = await send();
    expect(await read(w, id)).toMatchObject({
      publicState: "received",
      form: { formId: form.id, name: "Ask", processing: "request" },
    });
    await act(w, AcceptAlone, id);
    expect(await read(w, id)).toMatchObject({
      state: "accepted",
      publicState: "inProgress",
      issueId: null,
    });
    expect(codeOf(await act(w, AcceptAlone, id))).toBe(
      "intake.errors.report-decided",
    );
    await act(w, Complete, id);
    expect(await read(w, id)).toMatchObject({
      state: "closed",
      publicState: "resolved",
      issueId: null,
    });
    const stored = await w.mongo.db.clientReports.findById(new ObjectId(id));
    expect(stored?.closedAt).toBeInstanceOf(Date);
    expect(stored?.decidedAt).toBeInstanceOf(Date);
    expect(codeOf(await act(w, Complete, id))).toBe(
      "intake.errors.report-decided",
    );
  });

  test("the reporter reopens a completed one, which can be completed again", async () => {
    const { w, send } = await simple();
    const id = await send();
    await act(w, Complete, id);
    await w.data("ada", "reopenRequest", { id });
    expect(await read(w, id)).toMatchObject({
      state: "accepted",
      publicState: "inProgress",
    });
    await act(w, Complete, id);
    expect((await read(w, id)).publicState).toBe("resolved");
  });

  test("the reporter resolves an accepted one, and the team can decline a new one", async () => {
    const { w, send } = await simple();
    const id = await send();
    await act(w, AcceptAlone, id);
    await w.data("ada", "resolveRequest", { id });
    expect((await read(w, id)).publicState).toBe("resolved");
    const other = await send();
    await act(w, Decline, other, { reason: "No" });
    expect((await read(w, other)).publicState).toBe("declined");
    expect(codeOf(await act(w, Complete, other))).toBe(
      "intake.errors.report-decided",
    );
  });

  test("refuses a request without a simple form, another project's and one with issues", async () => {
    const { w, process, send } = await simple();
    const id = await send();
    expect(
      codeOf(
        await act(w, Complete, id, { projectId: new ObjectId().toString() }),
      ),
    ).toBe("intake.errors.wrong-project");
    await process("ticket");
    expect(codeOf(await act(w, Complete, id))).toBe(
      "intake.errors.not-simple-request",
    );
    await giveForm(w.kit, null);
    const builtIn = await w.file("ada");
    expect(codeOf(await act(w, AcceptAlone, builtIn))).toBe(
      "intake.errors.not-simple-request",
    );
    await process("request");
    await w.accept(id);
    expect(codeOf(await act(w, Complete, id))).toBe(
      "intake.errors.request-has-issues",
    );
    expect((await read(w, id)).state).toBe("accepted");
  });
});

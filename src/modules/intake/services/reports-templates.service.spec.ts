import { describe, expect, test } from "bun:test";
import { intakeKit } from "~/intake";
import { Accept, IssueByKey, send } from "~/reports";

describe("accepting a request", () => {
  test("the issue gets the template of its type when the request has no description", async () => {
    const kit = await intakeKit();
    const id = await send(kit, { type: "bug", description: "" });
    const accepted = await kit.asOwner.call<{
      acceptClientReport: { issueId: string };
    }>(Accept, { id });
    expect(accepted.acceptClientReport.issueId).toBeTruthy();
    const issue = await kit.asOwner.call<{ issue: { description: string } }>(
      IssueByKey,
      { key: "ABC-1" },
    );
    expect(issue.issue.description).toContain("Steps to reproduce");
    // The reporter's own words are kept.
    const worded = await send(kit, { type: "bug" });
    await kit.asOwner.call(Accept, { id: worded });
    const kept = await kit.asOwner.call<{ issue: { description: string } }>(
      IssueByKey,
      { key: "ABC-2" },
    );
    expect(kept.issue.description).toBe("I click it and nothing happens.");
  });
});

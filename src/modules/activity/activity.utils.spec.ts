import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { ActivityDocument } from "./activity.model";
import { eventOf, formTranslationsEvent, issueEvent } from "./activity.utils";

describe("eventOf", () => {
  test("builds the event from the journal row and the issue", () => {
    const projectId = new ObjectId();
    const issueId = new ObjectId();
    const at = new Date("2026-01-02T03:04:05.000Z");
    const activity = {
      id: "act-1",
      verb: "updated",
      projectId,
      issueId,
      issueKey: "PX-1",
      actorId: "u-1",
      changes: [{ field: "title" }, { field: "priority" }],
      at,
    } as unknown as ActivityDocument;
    expect(
      eventOf("org-1", activity, {
        statusId: "s-1",
        rank: "a",
        parentId: "p-2",
      }),
    ).toEqual({
      organisationId: "org-1",
      activityId: "act-1",
      verb: "updated",
      projectId: projectId.toHexString(),
      issueId: issueId.toHexString(),
      issueKey: "PX-1",
      actorId: "u-1",
      fields: ["title", "priority"],
      statusId: "s-1",
      rank: "a",
      parentId: "p-2",
      previousParentId: null,
      at: "2026-01-02T03:04:05.000Z",
    });
  });

  test("names the parent the change left", () => {
    const activity = {
      projectId: new ObjectId(),
      issueId: new ObjectId(),
      changes: [{ field: "parentId", from: "p-1", to: "p-2" }],
      at: new Date(),
    } as unknown as ActivityDocument;
    const issue = { statusId: "s-1", rank: "a", parentId: "p-2" };
    expect(eventOf("org-1", activity, issue)).toMatchObject({
      parentId: "p-2",
      previousParentId: "p-1",
    });
  });
});

describe("issueEvent", () => {
  test("turns the stored time into a date", () => {
    const out = issueEvent({ at: "2026-01-02T03:04:05.000Z" });
    expect(out.at).toEqual(new Date("2026-01-02T03:04:05.000Z"));
  });
});

describe("formTranslationsEvent", () => {
  test("tells the form only", () => {
    const event = { formId: "f", projectId: "p", organisationId: "o" };
    expect(formTranslationsEvent(event)).toEqual({ formId: "f" });
  });
});

import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  type NoticeData,
  noticeData,
  preferenceChange,
  preferencesOf,
  renderer,
  rowOf,
  TITLE_CLIP,
  wantedBy,
} from "./notifications.utils";

const data: NoticeData = {
  projectId: "p",
  issueId: "i",
  issueKey: "WEB-SITE-4",
  issueTitle: "The page is blank",
  actorId: "ada",
  commentId: null,
  activityId: "a",
};

const render = (live: [string, { name: string }][]) =>
  renderer({
    locale: "en",
    accountsOf: async (ids) =>
      ids
        .filter((id) => id === "ada")
        .map((id) => ({ id, name: "Ada stored" })),
    profiles: { profiles: async () => new Map(live) } as never,
  });

describe("the words of a notice", () => {
  test("names the actor live first, and leads to the issue", async () => {
    const view = await render([["ada", { name: "Ada live" }]])({
      type: "mention",
      data: { ...data },
    });

    expect(view.title).toContain("Ada live");
    expect(view.title).toContain("WEB-SITE-4");
    expect(view.body).toBe("The page is blank");
    expect(view.href).toBe("/projects/WEB-SITE/issues/WEB-SITE-4");
  });

  test("falls back to the stored name, then to a word for someone", async () => {
    const words = render([]);
    const known = await words({ type: "assigned", data: { ...data } });
    const gone = await words({
      type: "assigned",
      data: { ...data, actorId: "gone" },
    });

    expect(known.title).toContain("Ada stored");
    expect(gone.title).toContain("Someone");
  });
});

describe("the words of a new request", () => {
  const request: NoticeData = {
    ...data,
    issueId: null,
    issueKey: null,
    issueTitle: null,
    activityId: null,
    actorId: "system",
    reportId: "0123456789abcdef01a2b3c4",
    reportTitle: "Nothing saves",
    projectName: "Alpha",
  };

  test("carry the reference, the title and the project, and lead to the request", async () => {
    const view = await render([])({
      type: "newRequest",
      data: { ...request },
    });

    expect(view).toEqual({
      title: "New request #A2B3C4 in Alpha",
      body: "Nothing saves",
      href: "/requests/0123456789abcdef01a2b3c4",
    });
  });
});

describe("what a row carries", () => {
  test("keeps what the inbox renders and nothing else of the row", () => {
    const id = () => new ObjectId();
    const ids = { projectId: id(), issueId: id(), activityId: id() };
    const none = { reportTitle: null, projectName: null };
    const row = { ...data, ...ids, ...none, recipientId: "r", readAt: null };

    expect(noticeData(row as never)).toEqual({
      ...data,
      ...none,
      reportId: null,
      projectId: ids.projectId.toHexString(),
      issueId: ids.issueId.toHexString(),
      activityId: ids.activityId.toHexString(),
    });
  });
});

describe("preferences", () => {
  test("lists them per type and channel, with the locked ones", () => {
    const view = preferencesOf({
      value: { mention: { inApp: true, mail: false, push: true } },
      disabledBy: { mention: { inApp: "locked" } },
      showPreviews: true,
      quietHours: null,
      mailDigest: null,
      push: false,
    } as never);

    expect(view.preferences).toContainEqual({
      type: "mention",
      channel: "MAIL",
      enabled: false,
    });
    expect(view.disabledChannels).toEqual([
      { type: "mention", channel: "IN_APP" },
    ]);
  });

  test("leaves what is not given, and clears what is null", () => {
    const change = preferenceChange({
      preferences: [
        { type: "mention", channel: "MAIL", enabled: false },
        { type: "mention", channel: "PUSH", enabled: true },
      ],
      quietHours: null,
    });

    expect({ ...change.value }).toEqual({
      mention: { mail: false, push: true },
    } as never);
    expect(change.quietHours).toBeNull();
    expect(change).not.toHaveProperty("showPreviews");
    expect(change).not.toHaveProperty("mailDigest");
  });
});

describe("wantedBy and rowOf", () => {
  const recorded = {
    activity: {
      id: "act",
      _id: "act-id",
      verb: "updated",
      actorId: "owner",
    },
    organisationId: "org",
    issue: {
      _id: "issue-id",
      projectId: "project-id",
      key: "P-1",
      title: "t".repeat(TITLE_CLIP + 1),
      assigneeId: "ada",
      watcherIds: ["ada", "owner"],
    },
    comment: null,
    changes: [{ field: "parentId", from: "x", to: null }],
  } as unknown as Parameters<typeof wantedBy>[0];

  test("tells everyone but the actor, one row per change", () => {
    expect(
      wantedBy(recorded).map((w) => [w.recipientId, w.kind, w.dedupeKey]),
    ).toEqual([["ada", "watchedChange", "activity:act"]]);
  });

  test("copies the issue and the change, the title clipped", () => {
    const [wanted] = wantedBy(recorded);
    const row = rowOf(wanted as NonNullable<typeof wanted>);
    expect(row.issueKey).toBe("P-1");
    expect(row.issueTitle).toHaveLength(TITLE_CLIP);
    expect(row.commentId).toBeNull();
  });
});

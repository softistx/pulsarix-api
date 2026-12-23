import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { migrate } from "@softistx/mongo/migrations";
import { ObjectId } from "mongodb";
import { authApp, ownerWithOrganisation } from "~/auth";
import { forgetMigrationsFrom } from "~/migrations";
import { coreMongo, tenancy } from "../../config/db";
import { migrations } from ".";

const kit = authApp();

describe("the notice history", () => {
  test("copies the old rows once, read or not, with their dates, and deletes nothing", async () => {
    const { organisation } = await ownerWithOrganisation(kit);
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    await forgetMigrationsFrom(db, "2026-12-23-notice-history");
    const createdAt = new Date("2026-11-01T10:00:00Z");
    const readAt = new Date("2026-11-02T10:00:00Z");
    const row = (read: Date | null, n: number) => ({
      _id: new ObjectId(),
      recipientId: "someone",
      kind: "mention",
      activityId: null,
      projectId: new ObjectId(),
      issueId: new ObjectId(),
      issueKey: `ABC-${n}`,
      issueTitle: "Old",
      actorId: "actor",
      commentId: null,
      dedupeKey: `old:${n}`,
      readAt: read,
      digestedAt: null,
      createdAt,
      updatedAt: createdAt,
    });
    const rows = [row(readAt, 1), row(null, 2)];
    const notifications = db.collection("notifications");
    await notifications.insertMany(rows, { bypassDocumentValidation: true });

    await migrate(db, migrations);
    // Run again as if it had stopped before being recorded.
    await forgetMigrationsFrom(db, "2026-12-23-notice-history");
    await migrate(db, migrations);

    const notices = await coreMongo.db.notifyNotices.findMany({
      filter: { iss: organisation.id },
      sort: { seq: 1 },
    });
    expect(notices.map((n) => [n._id, n.ref, n.readAt, n.createdAt])).toEqual(
      rows.map((r) => [String(r._id), String(r._id), r.readAt, createdAt]),
    );
    const kept = await notifications.find({}).toArray();
    expect(kept.map((r) => r["handedAt"])).toEqual([createdAt, createdAt]);
    expect(kit.outbox.sent.filter((m) => m.text?.includes("ABC-1"))).toEqual(
      [],
    );
  });
});

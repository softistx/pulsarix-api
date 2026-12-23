import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { intakeKit } from "~/intake";
import { reportsOf } from "~/submit";
import { tenancy } from "../../../config/db";
import type { IntakeMongo } from "../intake.types";
import { storeReport } from "./store-report.service";

describe("a report and its notices are one write", () => {
  test("a notice that cannot be written keeps no report", async () => {
    const kit = await intakeKit();
    const mongo = (await tenancy.databaseOf(
      kit.organisation.id,
    )) as unknown as IntakeMongo;
    await kit.submit();
    const [kept] = await reportsOf(kit);
    const { _id, createdAt, updatedAt, createdBy, updatedBy, ...fields } =
      kept as Record<string, unknown>;

    const failed = storeReport(mongo, {
      organisationId: kit.organisation.id,
      // A name that is no text: the notification is refused.
      project: {
        _id: new ObjectId(kit.project.id),
        name: 1 as never,
        leadId: null,
      },
      fields: fields as never,
    });

    await expect(failed).rejects.toThrow();
    expect(await reportsOf(kit)).toHaveLength(1);
  });
});

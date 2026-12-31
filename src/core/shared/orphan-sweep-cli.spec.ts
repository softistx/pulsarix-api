import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { parseSweepFlags, recordsByOrganisation } from "./orphan-sweep-cli";

const tenancyOf = (
  tenants: { _id: ObjectId; suspendedAt?: Date | null }[],
) => ({
  eachTenant: <T>(
    run: (tenant: (typeof tenants)[number], mongo: string) => Promise<T>,
  ) => Promise.all(tenants.map((t) => run(t, t._id.toHexString()))),
});

describe("recordsByOrganisation", () => {
  test("leaves a suspended organisation out", async () => {
    const open = { _id: new ObjectId() };
    const frozen = { _id: new ObjectId(), suspendedAt: new Date() };
    const records = await recordsByOrganisation(
      tenancyOf([open, frozen]),
      async (mongo) => [mongo],
    );
    expect([...records]).toEqual([
      [open._id.toHexString(), [open._id.toHexString()]],
    ]);
  });

  test("fails when one organisation cannot be read", async () => {
    await expect(
      recordsByOrganisation(tenancyOf([{ _id: new ObjectId() }]), async () => {
        throw new Error("database down");
      }),
    ).rejects.toThrow("database down");
  });
});

describe("parseSweepFlags", () => {
  test("names the usage when refused", () => {
    expect(() => parseSweepFlags(["--force"], "usage: x")).toThrow("usage: x");
  });
});

import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { FormsMongo } from "../../forms/public";
import type { KeysCore } from "../services/keys.service";
import { formKeysLoader } from "./form-keys.data-loader";

describe("formKeysLoader", () => {
  const [one, none, other] = [new ObjectId(), new ObjectId(), new ObjectId()];

  test("reads the live keys of several forms at once", async () => {
    const filters: Record<string, unknown>[] = [];
    const organisationId = new ObjectId();
    const core = {
      db: {
        widgetKeys: {
          findMany: async ({ filter }: { filter: Record<string, unknown> }) => {
            filters.push(filter);
            return [{ label: "Site", formIds: [other, one] }];
          },
        },
      },
    } as unknown as KeysCore;
    const loader = formKeysLoader(async () => ({
      core,
      organisationId,
      mongo: {} as FormsMongo,
    }));
    const found = await loader.loadMany([one, none].map(String));
    expect(found).toMatchObject([[{ label: "Site" }], []]);
    expect(filters).toEqual([
      {
        organisationId,
        formIds: { $in: [one, none] },
        kind: { $ne: "link" },
        revokedAt: null,
      },
    ]);
  });

  test("answers null to a viewer who may not read keys", async () => {
    const loader = formKeysLoader(async () => null);
    expect(await loader.load(one.toHexString())).toBeNull();
  });
});

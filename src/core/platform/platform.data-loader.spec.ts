import { describe, expect, test } from "bun:test";
import { pictureVersionOf } from "@softistx/alxia-clavix/picture";
import type { Context } from "../../http/context";
import { pictureVersionOfAccount } from "./platform.data-loader";

const picture = "https://clavix.test/p.png";

describe("pictureVersionOfAccount", () => {
  test("reads the profiles of one tick in a single call", async () => {
    const asked: string[][] = [];
    const ctx = {
      profiles: {
        profiles: async (ids: string[]) => {
          asked.push(ids);
          return new Map([["a", { picture }]]);
        },
      },
    } as unknown as Context;
    const versions = await Promise.all([
      pictureVersionOfAccount(ctx, "a"),
      pictureVersionOfAccount(ctx, "b"),
    ]);
    expect(versions).toEqual([pictureVersionOf(picture), null]);
    expect(asked).toEqual([["a", "b"]]);
  });
});

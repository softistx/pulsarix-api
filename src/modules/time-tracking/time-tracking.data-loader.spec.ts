import { describe, expect, test } from "bun:test";
import type { MemberView } from "../../core/members/members.service";
import { timeTrackingLoaders } from "./time-tracking.data-loader";

const noTime = () => Promise.resolve(null);

describe("timeTrackingLoaders.members", () => {
  test("N people are one listing; someone who left is null", async () => {
    let listed = 0;
    const { members } = timeTrackingLoaders(noTime, () => {
      listed += 1;
      return Promise.resolve([{ id: "a", name: "Ann" } as MemberView]);
    });
    const [here, gone] = await Promise.all([
      members.load("a"),
      members.load("b"),
    ]);
    expect(listed).toBe(1);
    expect(here?.name).toBe("Ann");
    expect(gone).toBeNull();
  });

  test("a refused guard rejects every person of the batch", async () => {
    const { members } = timeTrackingLoaders(noTime, () =>
      Promise.reject(new Error("forbidden")),
    );
    const results = await Promise.allSettled([
      members.load("a"),
      members.load("b"),
    ]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  });
});

import { describe, expect, test } from "bun:test";
import { LOCK, lockedCommand } from "./lock";

const run = {
  argv: ["/usr/bin/bun", "deploy/deploy.ts", "--ui"],
  env: {},
  execPath: "/usr/bin/bun",
  flock: "/usr/bin/flock",
};

describe("lockedCommand", () => {
  test.each([["--ui"], ["--widget"], ["--widget-rollback"]])(
    "%s reruns the same script under the host's lock",
    (flag) => {
      const argv = ["/usr/bin/bun", "deploy/deploy.ts", flag];
      expect(lockedCommand({ ...run, argv })).toEqual([
        "/usr/bin/flock",
        "-w",
        "900",
        "-E",
        "75",
        LOCK,
        "/usr/bin/bun",
        "deploy/deploy.ts",
        flag,
      ]);
    },
  );

  test("a run that already holds the lock does not wait for it again", () => {
    const env = { SOFTISTX_DEPLOY_LOCKED: "1" };
    expect(lockedCommand({ ...run, env })).toBeUndefined();
  });

  test("a dry run and a machine without flock take no lock", () => {
    const argv = [...run.argv, "--dry-run"];
    expect(lockedCommand({ ...run, argv })).toBeUndefined();
    expect(lockedCommand({ ...run, flock: null })).toBeUndefined();
  });
});

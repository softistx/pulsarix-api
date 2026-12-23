import { describe, expect, mock, test } from "bun:test";
import { watchLanguages } from "./translations.reload";

const core = {} as Parameters<typeof watchLanguages>[0];

describe("watchLanguages", () => {
  test("reads again on each check, and logs a failing read once", async () => {
    let failing = false;
    const load = mock(async () => {
      if (failing) throw new Error("down");
    });
    const log = mock(() => {});
    const watcher = watchLanguages(core, { everyMs: 60_000, load, log });
    await watcher.check();
    failing = true;
    await watcher.check();
    await watcher.check();
    watcher.stop();
    expect(load).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledTimes(1);
  });
});

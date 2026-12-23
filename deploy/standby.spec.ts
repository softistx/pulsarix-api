import { describe, expect, test } from "bun:test";
import {
  behindStandby,
  type ContainerState,
  healthVerdict,
  SETTLE_MS,
  type StandbyDocker,
  standbyChoice,
  traefikLabelsDiffer,
} from "./standby";

const healthy = { status: "running", health: "healthy" };
const starting = { status: "running", health: "starting" };
const unhealthy = { status: "running", health: "unhealthy" };
const exited = { status: "exited", health: "unhealthy" };

describe("decisions", () => {
  test("no standby on a first deploy, a new one beside a running UI", () => {
    expect(standbyChoice(undefined, undefined)).toBe("none");
    expect(standbyChoice(exited, undefined)).toBe("none");
    expect(standbyChoice(healthy, undefined)).toBe("create");
    expect(standbyChoice(unhealthy, undefined)).toBe("create");
    expect(standbyChoice(healthy, healthy)).toBe("create");
  });

  test("a healthy leftover is kept when the regular UI cannot serve", () => {
    expect(standbyChoice(unhealthy, healthy)).toBe("reuse");
    expect(standbyChoice(undefined, healthy)).toBe("reuse");
  });

  test("a starting standby is waited for; exited, unhealthy or gone fails", () => {
    expect(healthVerdict(healthy)).toBe("healthy");
    expect(healthVerdict(starting)).toBe("wait");
    for (const state of [unhealthy, exited, undefined])
      expect(healthVerdict(state)).toBe("failed");
  });

  test("only traefik labels count, in any order", () => {
    const a = { "traefik.a": "1", "traefik.b": "2", other: "x" };
    expect(
      traefikLabelsDiffer(a, {
        "traefik.b": "2",
        "traefik.a": "1",
        other: "y",
      }),
    ).toBe(false);
    expect(traefikLabelsDiffer(a, { ...a, "traefik.c": "3" })).toBe(true);
  });
});

/** A docker of two containers that records what is done to it, in order. */
function fake(options: {
  ui?: ContainerState;
  leftover?: ContainerState;
  standby?: ContainerState;
  oldLabel?: string;
}) {
  const containers = new Map<string, ContainerState>();
  if (options.ui) containers.set("pulsarix-ui", options.ui);
  if (options.leftover) containers.set("pulsarix-ui-standby", options.leftover);
  const log: string[] = [];
  let replaced = false;
  let clock = 0;
  const docker: StandbyDocker = {
    state: async (name) => containers.get(name),
    labels: async (name) => ({
      "traefik.rule":
        name === "pulsarix-ui" && !replaced
          ? (options.oldLabel ?? "new")
          : "new",
    }),
    run: async (name) => {
      log.push("run");
      containers.set(name, options.standby ?? healthy);
    },
    stop: async (name) => {
      log.push(`stop ${name}`);
      containers.set(name, exited);
    },
    remove: async (name) => {
      if (containers.delete(name)) log.push(`remove ${name}`);
    },
    logs: async () => "",
    sleep: async (ms) => {
      clock += ms;
      log.push(`sleep ${ms}`);
    },
    now: () => clock,
    step: () => {},
  };
  const run = (replace: () => void = () => {}) =>
    behindStandby(
      docker,
      { namePrefix: "", timeoutMs: 4000 },
      {
        prepare: async () => {
          log.push("prepare");
        },
        replace: async () => {
          log.push("replace");
          replaced = true;
          containers.set("pulsarix-ui", healthy);
          replace();
        },
      },
    );
  return { log, containers, run };
}

const settle = `sleep ${SETTLE_MS}`;
const removed = "remove pulsarix-ui-standby";

describe("behindStandby", () => {
  test("does nothing without a UI", async () => {
    const f = fake({});
    expect(await f.run()).toBe(false);
    expect(f.log).toEqual([]);
  });

  test("API, standby, replace, then the standby goes, Traefik given time", async () => {
    const f = fake({ ui: healthy });
    expect(await f.run()).toBe(true);
    expect(f.log).toEqual([
      "prepare",
      "run",
      settle,
      "replace",
      settle,
      removed,
    ]);
  });

  test("changed Traefik labels: the old UI is stopped as soon as the standby is healthy", async () => {
    const f = fake({ ui: healthy, oldLabel: "old" });
    await f.run();
    expect(f.log.slice(1, 4)).toEqual(["run", "stop pulsarix-ui", "replace"]);
  });

  for (const [name, standby] of [
    ["never healthy", starting],
    ["that exits", exited],
  ] as const)
    test(`a standby ${name} is removed and the old UI left alone`, async () => {
      const f = fake({ ui: healthy, standby });
      await expect(f.run()).rejects.toThrow("The old UI is still serving");
      expect(f.log).not.toContain("replace");
      expect(f.log.at(-1)).toBe(removed);
      expect(f.containers.get("pulsarix-ui")).toEqual(healthy);
    });

  test("a failure with a healthy regular UI removes the standby", async () => {
    const f = fake({ ui: healthy });
    await expect(
      f.run(() => {
        throw new Error("up failed");
      }),
    ).rejects.toThrow("up failed");
    expect(f.containers.has("pulsarix-ui-standby")).toBe(false);
  });

  test("a failure with an unhealthy regular UI keeps the standby", async () => {
    const f = fake({ ui: healthy });
    await expect(
      f.run(() => {
        f.containers.set("pulsarix-ui", unhealthy);
        throw new Error("up failed");
      }),
    ).rejects.toThrow("up failed");
    expect(f.containers.get("pulsarix-ui-standby")).toEqual(healthy);
  });

  test("a leftover is removed before the new standby, or reused when it serves", async () => {
    const stale = fake({ ui: healthy, leftover: healthy });
    await stale.run();
    expect(stale.log.slice(0, 3)).toEqual(["prepare", removed, "run"]);
    const serving = fake({ ui: unhealthy, leftover: healthy });
    await serving.run();
    expect(serving.log).toEqual(["prepare", "replace", settle, removed]);
  });
});

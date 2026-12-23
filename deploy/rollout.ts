/**
 * Brings the built stack up: `up --wait`, the bumail key remount and, with the
 * UI already running, the standby of standby.ts. The docker side of both.
 */

import { statSync } from "node:fs";
import { $ } from "bun";
import { DRAIN_MARKER } from "./drain";
import {
  BUMAIL_KEY_MOUNT,
  bumailKeyExists,
  bumailKeyPath,
  keyMountStale,
} from "./lib-bumail";
import type { Stack } from "./lib-stack";
import { behindStandby, type StandbyDocker } from "./standby";

type Rollout = {
  stack: Stack;
  /** The `--profile` flags of this deploy. */
  profile: string[];
  ui: boolean;
  /** Seconds, as given to `--wait-timeout`. */
  timeout: string;
  step: (name: string, detail: string) => void;
};

function hostInode(path: string): string | undefined {
  try {
    return statSync(path, { bigint: true }).ino.toString();
  } catch {
    return undefined;
  }
}

async function mountedInode(container: string): Promise<string | undefined> {
  const res = await $`docker exec ${container} stat -c %i ${BUMAIL_KEY_MOUNT}`
    .quiet()
    .nothrow();
  const out = res.stdout.toString().trim();
  return res.exitCode === 0 && /^[0-9]+$/.test(out) ? out : undefined;
}

const up = (r: Rollout, ...extra: string[]) =>
  r.stack.compose(
    ...r.profile,
    "up",
    "-d",
    "--wait",
    "--wait-timeout",
    r.timeout,
    ...extra,
  );

/**
 * A rotated key replaces the file by rename: a running container's bind mount
 * still points to the old inode and `up -d` sees no change, so a service whose
 * mount is not the current file is recreated.
 */
async function remountKey(r: Rollout, service: "api" | "ui"): Promise<void> {
  if (!bumailKeyExists(r.stack.values)) return;
  const host = hostInode(bumailKeyPath(r.stack.values));
  const container = `${r.stack.namePrefix}pulsarix-${service}`;
  if (!keyMountStale(host, await mountedInode(container))) {
    r.step("skip", `${service} already mounts the current bumail key file`);
    return;
  }
  r.step("recreate", `${service}, to mount the current bumail key file`);
  await up(r, "--force-recreate", "--no-deps", service);
}

function standbyDocker(r: Rollout): StandbyDocker {
  return {
    state: async (name) => {
      const format =
        "{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}";
      const res = await $`docker container inspect -f ${format} ${name}`
        .quiet()
        .nothrow();
      if (res.exitCode !== 0) return undefined;
      const [status = "", health = ""] = res.stdout
        .toString()
        .trim()
        .split(" ");
      return { status, health };
    },
    labels: async (name) =>
      $`docker container inspect -f ${"{{json .Config.Labels}}"} ${name}`
        .quiet()
        .json(),
    run: async (name) => {
      await r.stack.compose(
        ...r.profile,
        "run",
        "-d",
        "--no-deps",
        "--name",
        name,
        "ui",
      );
    },
    stop: async (name) => {
      await $`docker stop ${name}`.quiet();
    },
    remove: async (name) => {
      await $`docker stop ${name}`.quiet().nothrow();
      await $`docker rm -f ${name}`.quiet().nothrow();
    },
    drainable: async (name) => {
      const res =
        await $`docker container inspect -f ${"{{json .Config.Healthcheck.Test}}"} ${name}`
          .quiet()
          .nothrow();
      return res.stdout.toString().includes(DRAIN_MARKER);
    },
    mark: async (name) => {
      const res = await $`docker exec ${name} touch ${DRAIN_MARKER}`
        .quiet()
        .nothrow();
      return res.exitCode === 0;
    },
    unmark: async (name) => {
      const script = `test -e ${DRAIN_MARKER} && rm -f ${DRAIN_MARKER}`;
      const res = await $`docker exec ${name} sh -c ${script}`
        .quiet()
        .nothrow();
      return res.exitCode === 0;
    },
    logs: async (name) => {
      const res = await $`docker logs --tail 40 ${name} 2>&1`.quiet().nothrow();
      return res.stdout.toString();
    },
    sleep: (ms) => Bun.sleep(ms),
    now: () => Date.now(),
    step: r.step,
  };
}

/** Throws when a container does not come up; see standby.ts for what is left. */
export async function rollout(r: Rollout): Promise<void> {
  const upAll = async () => {
    r.step("up", "");
    await up(r, "--remove-orphans");
  };
  if (r.ui) {
    const stoodIn = await behindStandby(
      standbyDocker(r),
      {
        namePrefix: r.stack.namePrefix,
        timeoutMs: Number(r.timeout) * 1000,
      },
      {
        prepare: async () => {
          r.step("api", "the API and its dependencies first");
          await up(r, "api");
          await remountKey(r, "api");
        },
        replace: async (recreate) => {
          if (recreate) {
            r.step("recreate", "ui, behind the standby");
            await up(r, "--force-recreate", "--no-deps", "ui");
          }
          await upAll();
          await remountKey(r, "ui");
        },
      },
    );
    if (stoodIn) return;
  }
  await upAll();
  await remountKey(r, "api");
  if (r.ui) await remountKey(r, "ui");
}

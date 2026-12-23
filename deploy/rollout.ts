/**
 * Brings the built stack up: `up --wait`, the key files remount and, with the
 * UI already running, the standby of standby.ts. The docker side of both.
 */

import { statSync } from "node:fs";
import { $ } from "bun";
import { DRAIN_MARKER } from "./drain";
import {
  ANTHROPIC_KEY_MOUNT,
  anthropicKeyExists,
  anthropicKeyPath,
} from "./lib-anthropic";
import {
  BUMAIL_KEY_MOUNT,
  bumailKeyExists,
  bumailKeyPath,
  keyMountStale,
} from "./lib-bumail";
import { PUSH_KEYS_MOUNT, pushKeysExist, pushKeysPath } from "./lib-push";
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

async function mountedInode(
  container: string,
  mount: string,
): Promise<string | undefined> {
  const res = await $`docker exec ${container} stat -c %i ${mount}`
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

/** The key files of the host that a service mounts. */
function mountedKeys({ values }: Stack, service: "api" | "ui") {
  const keys = [];
  if (bumailKeyExists(values))
    keys.push({
      name: "bumail",
      path: bumailKeyPath(values),
      mount: BUMAIL_KEY_MOUNT,
    });
  if (service === "api" && anthropicKeyExists(values))
    keys.push({
      name: "Anthropic",
      path: anthropicKeyPath(values),
      mount: ANTHROPIC_KEY_MOUNT,
    });
  if (service === "api" && pushKeysExist(values))
    keys.push({
      name: "VAPID",
      path: pushKeysPath(values),
      mount: PUSH_KEYS_MOUNT,
    });
  return keys;
}

/**
 * A rotated key replaces the file by rename: a running container's bind mount
 * still points to the old inode and `up -d` sees no change, so a service whose
 * mount is not the current file is recreated.
 */
async function remountKeys(r: Rollout, service: "api" | "ui"): Promise<void> {
  const container = `${r.stack.namePrefix}pulsarix-${service}`;
  for (const { name, path, mount } of mountedKeys(r.stack, service)) {
    const mounted = await mountedInode(container, mount);
    if (!keyMountStale(hostInode(path), mounted)) {
      r.step("skip", `${service} already mounts the current ${name} key file`);
      continue;
    }
    r.step("recreate", `${service}, to mount the current ${name} key file`);
    await up(r, "--force-recreate", "--no-deps", service);
  }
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
          await remountKeys(r, "api");
        },
        replace: async (recreate) => {
          if (recreate) {
            r.step("recreate", "ui, behind the standby");
            await up(r, "--force-recreate", "--no-deps", "ui");
          }
          await upAll();
          await remountKeys(r, "ui");
        },
      },
    );
    if (stoodIn) return;
  }
  await upAll();
  await remountKeys(r, "api");
  if (r.ui) await remountKeys(r, "ui");
}

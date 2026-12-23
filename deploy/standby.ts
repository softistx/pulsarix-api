/**
 * Keeps the public UI answering while its container is replaced: a second UI
 * container (a `compose run` one-off of the new image, with the service's
 * labels and healthcheck, so Traefik adds it to the same service) serves while
 * `up` recreates the regular one, then is removed. Each of the two is drained
 * before it stops (drain.ts), never both at once.
 *
 * Traefik drops a router that two containers define differently, so when the
 * `traefik.*` labels changed, the old UI is stopped as soon as the standby is
 * healthy (docs/deployment.md, "Deploying the UI without downtime").
 *
 * No docker here: everything goes through `StandbyDocker` (rollout.ts).
 */

import { drain, isHealthy, POLL_MS, SETTLE_MS, undrain } from "./drain";

export { isHealthy, SETTLE_MS };

export type ContainerState = { status: string; health: string };

export type StandbyDocker = {
  /** Undefined when there is no container of that name. */
  state: (name: string) => Promise<ContainerState | undefined>;
  labels: (name: string) => Promise<Record<string, string>>;
  /** `compose run -d` of the ui service under this name. */
  run: (name: string) => Promise<void>;
  /** Graceful; the container stays. */
  stop: (name: string) => Promise<void>;
  /** Stops gracefully, then removes; nothing when there is none. */
  remove: (name: string) => Promise<void>;
  /** Whether its healthcheck fails on the drain marker (an older one does not). */
  drainable: (name: string) => Promise<boolean>;
  /** Creates the drain marker; false when it could not. */
  mark: (name: string) => Promise<boolean>;
  /** Removes the drain marker; true only when there was one. */
  unmark: (name: string) => Promise<boolean>;
  /** The container's last log lines. */
  logs: (name: string) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  step: (name: string, detail: string) => void;
};

export const uiName = (namePrefix: string) => `${namePrefix}pulsarix-ui`;
export const standbyName = (namePrefix: string) =>
  `${uiName(namePrefix)}-standby`;

/**
 * - `none`: no UI is serving or running (first deploy): a plain `up`;
 * - `reuse`: the regular UI is not healthy and a standby kept by a failed run
 *   is: it may be the only one serving, so it stays until the new UI is up;
 * - `create`: remove any leftover and start a new standby.
 */
export function standbyChoice(
  regular: ContainerState | undefined,
  leftover: ContainerState | undefined,
): "none" | "reuse" | "create" {
  if (!isHealthy(regular) && isHealthy(leftover)) return "reuse";
  return regular?.status === "running" ? "create" : "none";
}

/** What a poll of a starting standby means; a gone container has failed. */
export function healthVerdict(
  state: ContainerState | undefined,
): "healthy" | "wait" | "failed" {
  if (isHealthy(state)) return "healthy";
  if (state?.status !== "running" && state?.status !== "created")
    return "failed";
  return state.health === "unhealthy" ? "failed" : "wait";
}

/** Whether the two containers give Traefik different `traefik.*` labels. */
export function traefikLabelsDiffer(
  a: Record<string, string>,
  b: Record<string, string>,
): boolean {
  const own = (labels: Record<string, string>) =>
    JSON.stringify(
      Object.entries(labels)
        .filter(([key]) => key.startsWith("traefik."))
        .sort(([x], [y]) => x.localeCompare(y)),
    );
  return own(a) !== own(b);
}

/** Starts the standby and waits for healthy; removes it and throws if not. */
async function startStandby(
  docker: StandbyDocker,
  name: string,
  timeoutMs: number,
): Promise<void> {
  await docker.remove(name);
  docker.step("standby", `${name}, the new UI beside the old one`);
  try {
    await docker.run(name);
    const deadline = docker.now() + timeoutMs;
    let verdict = healthVerdict(await docker.state(name));
    while (verdict === "wait" && docker.now() < deadline) {
      await docker.sleep(POLL_MS);
      verdict = healthVerdict(await docker.state(name));
    }
    if (verdict !== "healthy")
      throw new Error(
        verdict === "wait" ? "not healthy in time" : "exited or unhealthy",
      );
  } catch (error) {
    console.error(await docker.logs(name));
    await docker.remove(name);
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`${name}: ${why}. The old UI is still serving.`);
  }
  docker.step("healthy", name);
}

/** Removes the standby only once the regular UI can serve alone. */
async function retireStandby(
  docker: StandbyDocker,
  ui: string,
  name: string,
): Promise<void> {
  if (!isHealthy(await docker.state(ui))) {
    console.error(
      `${name} is KEPT: ${ui} is not healthy, the standby is the one serving. Fix the cause and deploy again with --ui.`,
    );
    return;
  }
  // Traefik must have seen the new UI before the standby goes; not when their
  // labels conflict, since only the standby's removal ends the conflict.
  if (
    !traefikLabelsDiffer(await docker.labels(ui), await docker.labels(name))
  ) {
    await docker.sleep(SETTLE_MS);
    await drain(docker, name);
  }
  await docker.remove(name);
  docker.step("retire", `${name} removed, ${ui} serves`);
}

/**
 * Runs `prepare` (the API and its dependencies), starts the standby, drains the
 * regular UI, runs `replace` (the full `up`), then retires the standby. Returns
 * false, having done nothing, when there is no UI to stand in for.
 *
 * `replace(true)` must recreate the UI container even when nothing changed:
 * `up --wait` fails on an unhealthy container that it leaves in place, and a new
 * one carries no marker.
 */
export async function behindStandby(
  docker: StandbyDocker,
  input: { namePrefix: string; timeoutMs: number },
  work: {
    prepare: () => Promise<void>;
    replace: (recreate: boolean) => Promise<void>;
  },
): Promise<boolean> {
  const ui = uiName(input.namePrefix);
  const name = standbyName(input.namePrefix);
  // An interrupted run may have left the standby marked: it is only relied on
  // undrained and healthy.
  if (!isHealthy(await docker.state(ui))) await undrain(docker, name);
  const choice = standbyChoice(
    await docker.state(ui),
    await docker.state(name),
  );
  if (choice === "none") return false;
  await work.prepare();
  if (choice === "reuse")
    docker.step("standby", `${name} of an earlier run is serving: kept`);
  else {
    // A healthy leftover here serves beside a healthy UI: drained before it goes.
    await drain(docker, name);
    await startStandby(docker, name, input.timeoutMs);
    if (
      traefikLabelsDiffer(await docker.labels(ui), await docker.labels(name))
    ) {
      docker.step("stop", `${ui}: its Traefik labels changed`);
      await docker.stop(ui);
    } else await docker.sleep(SETTLE_MS);
  }
  const drained = await drain(docker, ui);
  // A UI that is not serving is recreated too: it may hold an old marker.
  const recreate = drained || !isHealthy(await docker.state(ui));
  try {
    await work.replace(recreate);
  } finally {
    // The regular UI survives a replace that failed early: undrain it before
    // the standby may go.
    if (drained) await undrain(docker, ui);
    await retireStandby(docker, ui, name);
  }
  return true;
}

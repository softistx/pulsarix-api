/**
 * Takes a UI container out of Traefik's rotation while it still answers: its
 * healthcheck fails once DRAIN_MARKER exists, and Traefik leaves out a
 * container that is not healthy. Without it, a request already routed to a
 * container being removed hangs until the dial timeout.
 */

import type { ContainerState, StandbyDocker } from "./standby";

/** Named by the ui healthcheck of docker-compose.yaml. */
export const DRAIN_MARKER = "/tmp/pulsarix-draining";
/** Traefik applies docker events at most every 2 s (providersThrottleDuration). */
export const SETTLE_MS = 3000;
export const POLL_MS = 2000;
/** Above the 3 failed probes, 30 s apart, that make a container unhealthy. */
export const DRAIN_TIMEOUT_MS = 150_000;

export const isHealthy = (state: ContainerState | undefined): boolean =>
  state?.status === "running" && state.health === "healthy";

async function until(
  docker: StandbyDocker,
  name: string,
  done: (state: ContainerState | undefined) => boolean,
): Promise<boolean> {
  const deadline = docker.now() + DRAIN_TIMEOUT_MS;
  while (!done(await docker.state(name))) {
    if (docker.now() >= deadline) return false;
    await docker.sleep(POLL_MS);
  }
  return true;
}

const warn = (name: string, what: string) =>
  console.error(`warning: ${name} ${what}, going on`);

/** True once the marker is set; a slow or failed drain never fails a deploy. */
export async function drain(
  docker: StandbyDocker,
  name: string,
): Promise<boolean> {
  if (!isHealthy(await docker.state(name))) return false;
  if (!(await docker.drainable(name))) {
    docker.step("drain", `${name} skipped: its healthcheck ignores the marker`);
    return false;
  }
  docker.step("drain", `${name}, out of rotation before it stops`);
  if (!(await docker.mark(name))) {
    warn(name, "could not be marked");
    return false;
  }
  if (!(await until(docker, name, (state) => !isHealthy(state))))
    warn(name, `is still healthy after ${DRAIN_TIMEOUT_MS / 1000} s`);
  await docker.sleep(SETTLE_MS);
  return true;
}

/** Removes a marker, if there is one, and waits for the container to be back. */
export async function undrain(
  docker: StandbyDocker,
  name: string,
): Promise<void> {
  if (!(await docker.unmark(name))) return;
  docker.step("undrain", `${name} stays: back into rotation`);
  const back = (state: ContainerState | undefined) =>
    isHealthy(state) || state?.status !== "running";
  if (!(await until(docker, name, back)))
    warn(name, `is not healthy after ${DRAIN_TIMEOUT_MS / 1000} s`);
}

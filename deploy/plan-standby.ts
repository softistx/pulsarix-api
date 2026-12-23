/** The `--dry-run` lines of the standby UI (standby.ts). */

import { DRAIN_MARKER, DRAIN_TIMEOUT_MS } from "./drain";
import type { Step } from "./plan";
import { standbyName, uiName } from "./standby";

/**
 * What runs before the full `up` when a UI container already runs; with none,
 * a first deploy, these are skipped.
 */
export function standbySteps(
  input: { compose: string; namePrefix: string },
  profile: string,
  wait: string,
): Step[] {
  const name = standbyName(input.namePrefix);
  return [
    {
      name: "api",
      detail:
        "only when a UI already runs: the API and its dependencies first, then its key check",
      command: `${input.compose}${profile} ${wait} api`,
    },
    {
      name: "standby",
      detail: `only when a UI already runs: a second UI of the new image (a leftover ${name} is removed first, or kept if it is the one serving)`,
      command: `${input.compose}${profile} run -d --no-deps --name ${name} ui`,
    },
    {
      name: "healthy",
      detail: `wait for ${name}; on failure print its logs, remove it and stop: the old UI serves. If the Traefik labels changed, stop the old UI now`,
    },
    {
      name: "drain",
      detail: `only when a UI already runs: mark the old UI (${DRAIN_MARKER}) so that it turns unhealthy and Traefik drops it (up to ${DRAIN_TIMEOUT_MS / 1000} s, then go on), then recreate it (up --force-recreate --no-deps ui) before the full up. Skipped when its healthcheck ignores the marker`,
    },
  ];
}

export function retireStep(namePrefix: string): Step {
  return {
    name: "retire",
    detail: `once ${uiName(namePrefix)} is healthy (kept when it is not), drain ${standbyName(namePrefix)} the same way, then remove it`,
  };
}

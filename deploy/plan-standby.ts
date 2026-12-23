/** The `--dry-run` lines of the standby UI (standby.ts). */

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
  ];
}

export function retireStep(namePrefix: string): Step {
  return {
    name: "retire",
    detail: `remove ${standbyName(namePrefix)} once ${uiName(namePrefix)} is healthy (kept when it is not)`,
  };
}

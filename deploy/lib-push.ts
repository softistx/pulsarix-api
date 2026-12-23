/** The VAPID key pair file on the host, Web Push's: where it sits and how the deploy hands it over. */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { handToImageUserArgs } from "./lib-bumail";
import { DEPLOY_DIR } from "./lib-paths";

/**
 * PUSH_KEYS_FILE of the env file, else deploy/secrets/vapid.json. It is only
 * ever tested for existence here, never opened.
 */
export function pushKeysPath(values: Record<string, string>): string {
  const path = values["PUSH_KEYS_FILE"];
  return path ? resolve(DEPLOY_DIR, path) : `${DEPLOY_DIR}/secrets/vapid.json`;
}

export function pushKeysExist(
  values: Record<string, string>,
  exists: (path: string) => boolean = existsSync,
): boolean {
  return exists(pushKeysPath(values));
}

/** Where the override mounts the keys in the api container. */
export const PUSH_KEYS_MOUNT = "/run/secrets/vapid_keys";

/** `handToImageUserArgs` of the key pair file. */
export function pushKeysChownArgs(
  values: Record<string, string>,
  namePrefix: string,
): string[] {
  return handToImageUserArgs(pushKeysPath(values), values, namePrefix);
}

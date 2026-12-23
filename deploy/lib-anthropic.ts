/** The Anthropic key on the host, the form translator's: where it sits and how the deploy hands it over. */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { handToImageUserArgs } from "./lib-bumail";
import { DEPLOY_DIR } from "./lib-paths";

/**
 * ANTHROPIC_KEY_FILE of the env file, else deploy/secrets/anthropic.key. It is
 * only ever tested for existence here, never opened.
 */
export function anthropicKeyPath(values: Record<string, string>): string {
  const path = values["ANTHROPIC_KEY_FILE"];
  return path
    ? resolve(DEPLOY_DIR, path)
    : `${DEPLOY_DIR}/secrets/anthropic.key`;
}

export function anthropicKeyExists(
  values: Record<string, string>,
  exists: (path: string) => boolean = existsSync,
): boolean {
  return exists(anthropicKeyPath(values));
}

/** Where the override mounts the key in the api container. */
export const ANTHROPIC_KEY_MOUNT = "/run/secrets/anthropic_key";

/** `handToImageUserArgs` of the Anthropic key file. */
export function anthropicKeyChownArgs(
  values: Record<string, string>,
  namePrefix: string,
): string[] {
  return handToImageUserArgs(anthropicKeyPath(values), values, namePrefix);
}

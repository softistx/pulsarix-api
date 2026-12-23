/** The bumail service key on the host: where it sits and how the deploy hands it to the API image's user. */

import { existsSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { DEPLOY_DIR } from "./lib-paths";

/**
 * Where the bumail service key sits on the host: BUMAIL_KEY_FILE of the env
 * file, else deploy/secrets/bumail.key. The deploy hands it to the container's
 * user, mode 0600 (bumailKeyChownArgs); the host user's uid is not trusted.
 * It is only ever tested for existence here, never opened.
 */
export function bumailKeyPath(values: Record<string, string>): string {
  const path = values["BUMAIL_KEY_FILE"];
  return path ? resolve(DEPLOY_DIR, path) : `${DEPLOY_DIR}/secrets/bumail.key`;
}

/** Whether the key file exists (tested, never opened). */
export function bumailKeyExists(
  values: Record<string, string>,
  exists: (path: string) => boolean = existsSync,
): boolean {
  return exists(bumailKeyPath(values));
}

/** Where the override mounts the key in the api and ui containers. */
export const BUMAIL_KEY_MOUNT = "/run/secrets/bumail_key";

/**
 * Whether a container must be recreated to see the current key file: its mount
 * points to another inode than the host file (a rotation replaces the file by
 * rename). An inode that could not be read, on either side, means recreate.
 * Only inodes are compared: the key is never opened.
 */
export function keyMountStale(
  host: string | undefined,
  mounted: string | undefined,
): boolean {
  return host === undefined || mounted === undefined || host !== mounted;
}

/**
 * The `docker run` arguments of the root one-shot that hands a secret file to
 * the API image's user (its `bun` account, looked up in the image rather than
 * assumed), mode 0600, run from the built API image: no sudo, no network, only
 * that file touched, nothing read. The UI image runs as the same uid (1000).
 */
export function handToImageUserArgs(
  path: string,
  values: Record<string, string>,
  namePrefix: string,
): string[] {
  const image = `${namePrefix}pulsarix-api:${values["TAG"] || "local"}`;
  return [
    "run",
    "--rm",
    "--user",
    "0",
    "--network",
    "none",
    "--entrypoint",
    "sh",
    "-v",
    `${dirname(path)}:/s`,
    image,
    "-c",
    'chown "$(id -u bun):$(id -g bun)" "/s/$1" && chmod 0600 "/s/$1"',
    "sh",
    basename(path),
  ];
}

/** `handToImageUserArgs` of the bumail key file. */
export function bumailKeyChownArgs(
  values: Record<string, string>,
  namePrefix: string,
): string[] {
  return handToImageUserArgs(bumailKeyPath(values), values, namePrefix);
}

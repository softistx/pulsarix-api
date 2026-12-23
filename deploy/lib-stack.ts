/** The compose stack: its files, the loaded stack and the paths and URIs its scripts need. */

import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { $ } from "bun";
import { anthropicKeyExists } from "./lib-anthropic";
import { bumailKeyPath } from "./lib-bumail";
import { fail, flagValue } from "./lib-cli";
import { checkEnvFile, composeEnv, parseEnv, resolvePrefix } from "./lib-env";
import { DEPLOY_DIR } from "./lib-paths";
import { pushKeysExist } from "./lib-push";

/**
 * The compose files of the stack: the base one, plus the bumail key override
 * (the secret mounted read-only, BUMAIL_API_KEY_FILE set) only when the key
 * file exists. Without it the API stays on SMTP; MAIL_TRANSPORT=bumail then
 * refuses to start. Likewise the Anthropic key override, without which form
 * translation is unavailable, and the VAPID key override, without which Web
 * Push is.
 */
export function composeFiles(
  values: Record<string, string>,
  exists: (path: string) => boolean = existsSync,
): string[] {
  const files = ["-f", `${DEPLOY_DIR}/docker-compose.yaml`];
  if (exists(bumailKeyPath(values)))
    files.push("-f", `${DEPLOY_DIR}/docker-compose.bumail.yaml`);
  if (anthropicKeyExists(values, exists))
    files.push("-f", `${DEPLOY_DIR}/docker-compose.anthropic.yaml`);
  if (pushKeysExist(values, exists))
    files.push("-f", `${DEPLOY_DIR}/docker-compose.push.yaml`);
  return files;
}

export type Stack = {
  envFile: string;
  values: Record<string, string>;
  prefix: string;
  /** `<prefix>-` or empty: the docker namespace of container names. */
  namePrefix: string;
  compose: (...args: string[]) => ReturnType<typeof $>;
  /** Like compose, with extra variables in the compose process only (a secret
   * passed to `exec -e NAME` this way never appears in an argument list). */
  composeWith: (
    extra: Record<string, string>,
    ...args: string[]
  ) => ReturnType<typeof $>;
};

/**
 * Loads the stack named by `--env` (default deploy/.env) and `--prefix`. The compose process gets the file's values
 * and loses any shell export of the same names, so a stale export in a profile
 * cannot decide what a container receives.
 */
export async function loadStack(args: string[]): Promise<Stack> {
  const envFile = resolve(flagValue(args, "--env") ?? `${DEPLOY_DIR}/.env`);
  checkEnvFile(envFile);
  const values = parseEnv(await Bun.file(envFile).text());
  let prefix: string;
  try {
    prefix = resolvePrefix(flagValue(args, "--prefix"), values["STACK_PREFIX"]);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  const env = composeEnv(process.env, values, prefix);
  const files = composeFiles(values);
  return {
    envFile,
    values,
    prefix,
    namePrefix: prefix ? `${prefix}-` : "",
    compose: (...rest) =>
      $`docker compose ${files} --env-file ${envFile} ${rest}`
        .cwd(DEPLOY_DIR)
        .env(env),
    composeWith: (extra, ...rest) =>
      $`docker compose ${files} --env-file ${envFile} ${rest}`
        .cwd(DEPLOY_DIR)
        .env({ ...env, ...extra }),
  };
}

/** The UI checkout the image is built from, as an absolute path. */
export function uiContext(values: Record<string, string>): string {
  const ctx = values["UI_CONTEXT"] ?? "../../pulsarix-ui";
  return isAbsolute(ctx) ? ctx : resolve(DEPLOY_DIR, ctx);
}

/**
 * The root URI of the stack's Mongo, for the restore and the drill (run inside
 * the backup container). No database in the path: mongorestore reads one there
 * as `--db`, which `--nsInclude` refuses.
 */
export function mongoRootUri(namePrefix: string, rootPassword: string): string {
  return `mongodb://root:${rootPassword}@${namePrefix}pulsarix-mongo:27017/?replicaSet=rs0&authSource=admin`;
}

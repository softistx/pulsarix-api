/** The UI's captcha signing secret on the host: where it sits, and the refusal of a `--ui` deploy without it. */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { handToImageUserArgs } from "./lib-bumail";
import { DEPLOY_DIR } from "./lib-paths";

/**
 * Where the captcha secret sits on the host: CAPTCHA_SECRET_FILE_HOST of the
 * env file, else deploy/secrets/captcha.secret. Only tested for existence
 * here, never opened.
 */
export function captchaSecretPath(values: Record<string, string>): string {
  const path = values["CAPTCHA_SECRET_FILE_HOST"];
  return path
    ? resolve(DEPLOY_DIR, path)
    : `${DEPLOY_DIR}/secrets/captcha.secret`;
}

/** Why a `--ui` deploy cannot go on, with the command that fixes it; else undefined. */
export function captchaSecretProblem(
  values: Record<string, string>,
  exists: (path: string) => boolean = existsSync,
): string | undefined {
  const path = captchaSecretPath(values);
  if (exists(path)) return undefined;
  const target = values["CAPTCHA_SECRET_FILE_HOST"]
    ? path
    : "deploy/secrets/captcha.secret";
  return `the captcha secret file ${path} is missing (the UI's demo and contact forms need it): make it once on the host with\n  umask 077; openssl rand -base64 48 > ${target}`;
}

/** Hands the captcha secret to the images' user (uid 1000), mode 0600. */
export function captchaSecretChownArgs(
  values: Record<string, string>,
  namePrefix: string,
): string[] {
  return handToImageUserArgs(captchaSecretPath(values), values, namePrefix);
}

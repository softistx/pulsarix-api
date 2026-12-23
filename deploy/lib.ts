/**
 * What deploy.ts shares with the specs, split by responsibility and re-exported
 * here so callers keep one import:
 * - lib-paths: the deploy folder and the API root;
 * - lib-cli: a flag's value and a clean exit;
 * - lib-env: the stack's env file (token, mode, parsing, compose environment);
 * - lib-bumail: the bumail service key on the host;
 * - lib-anthropic: the Anthropic key on the host;
 * - lib-push: the VAPID key pair file on the host;
 * - lib-captcha: the UI's captcha secret on the host;
 * - lib-stack: the compose files, the loaded stack, the UI and Mongo helpers.
 * It lives beside the compose files because the deploy scripts are the only
 * callers: nothing else in the repository drives the stack.
 */

export {
  anthropicKeyChownArgs,
  anthropicKeyExists,
  anthropicKeyPath,
} from "./lib-anthropic";
export {
  bumailKeyChownArgs,
  bumailKeyExists,
  bumailKeyPath,
} from "./lib-bumail";
export {
  captchaSecretChownArgs,
  captchaSecretPath,
  captchaSecretProblem,
} from "./lib-captcha";
export { fail, flagValue } from "./lib-cli";
export {
  checkEnvFile,
  composeEnv,
  ensureReadToken,
  parseEnv,
  resolvePrefix,
} from "./lib-env";
export { API_ROOT, DEPLOY_DIR } from "./lib-paths";
export { pushKeysChownArgs, pushKeysExist } from "./lib-push";
export {
  composeFiles,
  loadStack,
  mongoRootUri,
  type Stack,
  uiContext,
} from "./lib-stack";

/** Where the deploy scripts sit: the deploy folder and the API checkout. */

import { dirname, resolve } from "node:path";

export const DEPLOY_DIR = dirname(new URL(import.meta.url).pathname);
export const API_ROOT = resolve(DEPLOY_DIR, "..");

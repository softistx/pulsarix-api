import type { PushOptions } from "@softistx/notify";
import {
  checkEndpoint,
  createWebPushSender,
  loadVapidKeyFile,
} from "@softistx/push";
import { env } from "./env";

// The push services of the browsers: an endpoint anywhere else is refused, at
// subscribe and at send.
export const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "*.push.services.mozilla.com",
  "web.push.apple.com",
  "*.notify.windows.com",
];

export const pushEndpointCheck = (endpoint: string) =>
  checkEndpoint(endpoint, { allowedHosts: PUSH_HOSTS });

// Web Push with the key pair of `path` (VAPID_KEYS_FILE); undefined without a
// variable or a file. A malformed file throws (at boot), naming what is wrong
// and never a key.
export async function serverPush(
  path: string | undefined = env.VAPID_KEYS_FILE,
): Promise<PushOptions | undefined> {
  if (!path) return undefined;
  const keyRing = await loadVapidKeyFile(path);
  if (!keyRing) return undefined;
  return {
    sender: await createWebPushSender({ keyRing, allowedHosts: PUSH_HOSTS }),
    keys: keyRing,
  };
}

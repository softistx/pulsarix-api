import { defineMiddleware } from "@softistx/alxia";
import { clientHeader } from "../../http/csrf";
import type { LiveProfiles } from "../auth/live-profile";
import type { Viewer } from "../auth/viewer";

// GET /media/avatar: the signed-in account's own picture, streamed from the
// address Clavix gave (`picture`, read live from the cached profile, never
// stored and never in the schema),
// so the browser only ever talks to this API's origin (through the BFF's
// `/media`). The same CSRF header and Clavix token as the other /media routes.
// What it fetches and returns is bounded: no redirect followed, an image type
// the browser cannot run as script (no SVG), at most 5 MiB, 5 seconds.
export const AVATAR_PATH = "/media/avatar";
const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 5_000;
const IMAGE = /^image\/(png|jpe?g|webp|gif|avif)$/;

const refuse = (status: number) =>
  new Response(null, { status, headers: { "cache-control": "no-store" } });

// How the picture's address is reached: `fetch`, or a fake in a spec.
export type AvatarFetch = (url: string, init: RequestInit) => Promise<Response>;

// The body, read chunk by chunk and abandoned past the limit; null when over.
async function boundedBody(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[]);
}

export function avatarRoutes(
  profiles: Pick<LiveProfiles, "profile">,
  fetcher: AvatarFetch = fetch,
) {
  return defineMiddleware<{ viewer: Viewer | null }>()(
    async ({ request, viewer }, next) => {
      if (new URL(request.url).pathname !== AVATAR_PATH) return next();
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response(null, {
          status: 405,
          headers: { allow: "GET, HEAD" },
        });
      }
      if (!request.headers.get(clientHeader)?.trim()) return refuse(403);
      if (!viewer) return refuse(401);
      const picture = (await profiles.profile(viewer.id))?.picture;
      if (!picture) return refuse(404);
      try {
        const upstream = await fetcher(picture, {
          redirect: "manual",
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { accept: "image/*" },
        });
        const type = upstream.headers.get("content-type")?.split(";")[0] ?? "";
        const length = Number(upstream.headers.get("content-length") ?? 0);
        if (!upstream.ok || !IMAGE.test(type.trim()) || length > MAX_BYTES) {
          return refuse(404);
        }
        const bytes = await boundedBody(upstream);
        if (!bytes) return refuse(404);
        return new Response(bytes, {
          headers: {
            "content-type": type.trim(),
            "cache-control": "private, max-age=300",
            "x-content-type-options": "nosniff",
            "content-security-policy": "default-src 'none'; sandbox",
          },
        });
      } catch {
        // The provider did not answer in time: later, not an error page.
        return refuse(503);
      }
    },
  );
}

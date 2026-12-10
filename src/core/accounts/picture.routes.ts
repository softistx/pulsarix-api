import { defineMiddleware } from "@softistx/alxia";
import {
  CLAVIX_PICTURE_PATH,
  type ClavixPictureOptions,
  clavixPictureHandler,
  clavixPictureRoute,
} from "@softistx/alxia-clavix/picture";
import type { JanusMembership } from "../auth/membership";
import type { Viewer } from "../auth/viewer";

// GET /media/accounts/:accountId/picture?v=<pictureVersion>: an account's
// Clavix picture, read live and streamed by @softistx/alxia-clavix/picture, so
// the browser only ever talks to this API's origin (through the BFF's
// `/media`). The route is the package's; what is the app's is who may see whom.
export const PICTURE_PATH = CLAVIX_PICTURE_PATH;

type Reads = Pick<JanusMembership, "organizationsOf">;

// Who may see whose picture: the signed-in account its own, and the members of
// an organisation they both belong to. A request with no viewer, or an account
// that shares no organisation with it, sees nothing (the route answers 404, as
// for a missing picture).
export async function mayViewPicture(
  membership: Reads,
  viewer: Pick<Viewer, "id"> | null,
  accountId: string,
) {
  if (!viewer) return false;
  if (viewer.id === accountId) return true;
  const [mine, theirs] = await Promise.all([
    membership.organizationsOf(viewer.id),
    membership.organizationsOf(accountId),
  ]);
  const shared = new Set(theirs.map(({ organizationId }) => organizationId));
  return mine.some(({ organizationId }) => shared.has(organizationId));
}

export interface PictureDeps {
  // The machine client of the live Clavix reads (only `user` is used) and the
  // issuer the pictures are fetched from: read at the first request, so an
  // app without the Clavix variables still boots.
  machine: () => ClavixPictureOptions["machine"];
  issuer: () => string;
  membership: Reads;
  // How the picture's address is reached (`fetch`); a spec gives a fake.
  fetch?: ClavixPictureOptions["fetch"];
}

// The two middlewares to mount, in order: `viewer` notes who asked (the
// package's `authorize` is given the request only), `route` serves.
export function pictureRoutes(deps: PictureDeps) {
  const viewers = new WeakMap<Request, Viewer | null>();
  let handler: ReturnType<typeof clavixPictureHandler> | undefined;
  const handle = (request: Request, accountId: string) => {
    handler ??= clavixPictureHandler({
      machine: deps.machine(),
      issuer: deps.issuer(),
      ...(deps.fetch && { fetch: deps.fetch }),
      authorize: (asked, id) =>
        mayViewPicture(deps.membership, viewers.get(asked) ?? null, id),
    });
    return handler(request, accountId);
  };
  return {
    viewer: defineMiddleware<{ viewer: Viewer | null }>()(
      ({ request, viewer }, next) => {
        const { pathname } = new URL(request.url);
        if (/^\/media\/accounts\/[^/]+\/picture$/.test(pathname)) {
          viewers.set(request, viewer);
        }
        return next();
      },
    ),
    route: clavixPictureRoute(handle),
  };
}

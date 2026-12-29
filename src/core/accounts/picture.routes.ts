import type { BaseContext } from "@softistx/alxia";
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
// Whether the account is a platform operator now (a revoked one is not).
export type IsOperator = (accountId: string) => Promise<boolean>;

// Who may see whose picture: the signed-in account its own, and the members of
// an organisation they both belong to. A request with no viewer, or an account
// that shares no organisation with it, sees nothing (the route answers 404, as
// for a missing picture).
export async function mayViewPicture(
  membership: Reads,
  isOperator: IsOperator,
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
  if (mine.some(({ organizationId }) => shared.has(organizationId)))
    return true;
  // The console's case: an operator sees another operator, and no one else.
  return (await isOperator(viewer.id)) && (await isOperator(accountId));
}

export interface PictureDeps {
  // The machine client of the live Clavix reads (only `user` is used) and the
  // issuer the pictures are fetched from: read at the first request, so an
  // app without the Clavix variables still boots.
  machine: () => ClavixPictureOptions["machine"];
  issuer: () => string;
  membership: Reads;
  isOperator: IsOperator;
  // How the picture's address is reached (`fetch`); a spec gives a fake.
  fetch?: ClavixPictureOptions["fetch"];
}

// The route to mount: the package gives `authorize` the route's context, so
// the viewer an earlier middleware resolved is read from it.
type Ctx = BaseContext & { viewer: Viewer | null };

export function pictureRoutes(deps: PictureDeps) {
  let handler: ReturnType<typeof clavixPictureHandler<Ctx>> | undefined;
  const handle = (request: Request, accountId: string, context: Ctx) => {
    handler ??= clavixPictureHandler<Ctx>({
      machine: deps.machine(),
      issuer: deps.issuer(),
      ...(deps.fetch && { fetch: deps.fetch }),
      authorize: (_request, id, { viewer }) =>
        mayViewPicture(deps.membership, deps.isOperator, viewer, id),
    });
    return handler(request, accountId, context);
  };
  return { route: clavixPictureRoute<Ctx>(handle) };
}

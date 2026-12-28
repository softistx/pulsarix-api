import { defineMiddleware } from "@softistx/alxia";
import {
  type MediaBucket,
  type MediaRefusal,
  mediaRoutes,
} from "@softistx/alxia-media";
import type { CoreMongo } from "../../config/db";
import type { ScopedRequestScope, Viewer } from "../../http/context";
import { clientHeader } from "../../http/csrf";
import { type Access, requirePermission } from "../access";
import type { JanusMembership } from "../auth/membership";
import { fail } from "../shared/errors";
import { refusalOf } from "../shared/refusal";
import { consumeOrRefuse } from "../shared/throttle";
import {
  logoNotFound,
  logoTooLarge,
  logoUnavailable,
  logoUnsupportedType,
} from "./organisations.errors";
import {
  LOGO_MAX_BYTES,
  type LogoAccess,
  logoKind,
  logoTypes,
} from "./organisations.kinds";
import type { LogoLimits } from "./organisations.limits";
import { logoFolder } from "./organisations.store";

export interface LogoRouteDeps {
  // The file store, or none when S3 is not configured (503).
  bucket: MediaBucket | undefined;
  core: Pick<CoreMongo, "db">;
  membership: Pick<JanusMembership, "roleOf">;
  access: Access;
  // The request's tenant scope, as /graphql's context builds it.
  scopeOf: (
    request: Request,
    viewer: Viewer | null,
  ) => () => Promise<ScopedRequestScope>;
  // The per-account upload limit, or none without Redis. Never defaulted.
  uploads: LogoLimits["organisationLogoUpload"] | undefined;
}

const refusalBody = (error: unknown) => refusalOf(error, logoUnavailable);

// The organisation a logo is read from: the one that carries the key, for its
// members only. Anyone else gets the same 404 as for a key nobody carries.
async function ownerOf(deps: LogoRouteDeps, key: string, viewer: Viewer) {
  const owner = await deps.core.db.organisations.findFirst({
    logoKey: key,
    status: "active",
  });
  const id = owner?._id.toHexString();
  if (!id || !(await deps.membership.roleOf(id, viewer.id))) {
    throw logoNotFound();
  }
  return id;
}

// The organisation of an upload: the one `x-organization-id` names, for who
// manages it.
async function uploadInto(
  deps: LogoRouteDeps,
  request: Request,
  viewer: Viewer,
) {
  const call = {
    request,
    viewer,
    access: deps.access,
    scope: deps.scopeOf(request, viewer),
    mutating: true,
  };
  const { tenant } = await requirePermission(call, "organisation:manage");
  if (deps.uploads) {
    const by = { accountId: viewer.id };
    await consumeOrRefuse(deps.uploads, by, "logo upload");
  }
  return tenant._id.toHexString();
}

function logoGuard(deps: LogoRouteDeps) {
  return defineMiddleware<{ viewer: Viewer | null }>()(
    async ({ request, viewer, reply }, next) => {
      try {
        if (!request.headers.get(clientHeader)?.trim()) {
          throw fail("auth.errors.client-header-required", {
            params: { header: clientHeader },
            status: 403,
          });
        }
        if (!viewer) throw fail("auth.errors.unauthenticated", { status: 401 });
        if (!deps.bucket) throw logoUnavailable();
        const organisationId =
          request.method === "PUT"
            ? await uploadInto(deps, request, viewer)
            : await ownerOf(
                deps,
                new URL(request.url).pathname.split("/").at(-1) ?? "",
                viewer,
              );
        return await next({ logo: { organisationId } });
      } catch (error) {
        const refusal = refusalBody(error);
        if (!refusal) throw error;
        return reply(refusal.status, refusal.body);
      }
    },
  );
}

function refusalError({ code }: MediaRefusal) {
  if (code === "too_large") return logoTooLarge(LOGO_MAX_BYTES);
  if (code === "unsupported_type") return logoUnsupportedType(logoTypes);
  if (code === "not_found") return logoNotFound();
  return code === "unavailable" ? logoUnavailable() : null;
}

const dead = () => {
  throw logoUnavailable();
};
// What the routes are built over without S3: the guard refuses first.
const noBucket: MediaBucket = { open: dead, put: dead, delete: dead };

// PUT /media/logos (the raw image in, `{ key, contentType, size }` out) and GET
// /media/logos/:key. The upload is put on the organisation afterwards, by
// `updateOrganisation(input: { logoKey })`.
export function logoRoutes(deps: LogoRouteDeps) {
  const routes = mediaRoutes([logoKind], {
    bucket: deps.bucket ?? noBucket,
    prefix: "/media",
    keyPrefix: ({ logo }: LogoAccess) => logoFolder(logo.organisationId),
    refusal: (refusal, { reply }) => {
      const failure = refusalError(refusal);
      const answer = failure ? refusalBody(failure) : null;
      return answer ? reply(answer.status, answer.body) : undefined;
    },
  });
  return { guard: logoGuard(deps), routes };
}

import { defineMiddleware } from "@softistx/alxia";
import { requirePermission } from "../../../core/access";
import { fail } from "../../../core/shared/errors";
import { consumeOrRefuse } from "../../../core/shared/throttle";
import type { Viewer } from "../../../http/context";
import { clientHeader } from "../../../http/csrf";
import { mediaUnavailable, refusalBody } from "../../attachments/public";
import type { DocumentPipelineDeps } from "../documents.deps";

// The checks before a documents route runs: the CSRF header, the Bearer token,
// the store, `organisation:manage` for reads and writes alike, then the
// account's upload limit.
export function documentGuard(deps: DocumentPipelineDeps) {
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
        if (!deps.media) throw mediaUnavailable();
        const writing = request.method === "PUT";
        const call = {
          request,
          viewer,
          access: deps.access,
          scope: deps.scopeOf(request, viewer),
          mutating: writing,
        };
        const scope = await requirePermission(call, "organisation:manage");
        if (writing && deps.uploads) {
          const by = { accountId: viewer.id };
          await consumeOrRefuse(deps.uploads, by, "attachment upload");
        }
        return await next({ documents: { scope } });
      } catch (error) {
        const refusal = refusalBody(error);
        if (!refusal) throw error;
        return reply(refusal.status, refusal.body);
      }
    },
  );
}

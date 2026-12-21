import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { LinksService } from "./links.service";

// The service of the request's organisation, once the guard let the viewer in.
export async function scoped(ctx: Context) {
  const { mongo, tenant } = await requirePermission(ctx, "issue:write");
  return new LinksService(
    mongo,
    requireViewer(ctx).id,
    tenant._id.toHexString(),
  );
}

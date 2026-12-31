import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { DocumentsService } from "./documents.service";

// The service of the request's organisation, once the guard let the viewer in.
export async function documentsManager(ctx: Context) {
  const { mongo, tenant } = await requirePermission(ctx, "organisation:manage");
  return new DocumentsService(mongo, tenant._id.toHexString());
}

export async function publisher(ctx: Context) {
  const documents = await documentsManager(ctx);
  return { documents, by: requireViewer(ctx).id };
}

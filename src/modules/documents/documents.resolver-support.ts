import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { shippedFor } from "../../i18n/shipped";
import { queueSignerMail } from "./documents.dispatch";
import { DocumentsService, SendingsService } from "./services";

// The service of the request's organisation, once the guard let the viewer in.
export async function documentsManager(ctx: Context) {
  const { mongo, tenant } = await requirePermission(ctx, "organisation:manage");
  return new DocumentsService(mongo, tenant._id.toHexString());
}

export async function publisher(ctx: Context) {
  const documents = await documentsManager(ctx);
  return { documents, by: requireViewer(ctx).id };
}

export async function sendings(ctx: Context) {
  const { mongo, tenant } = await requirePermission(ctx, "organisation:manage");
  return new SendingsService(mongo, {
    organisationId: tenant._id.toHexString(),
    dispatch: queueSignerMail,
    clock: () => new Date(),
  });
}

// Who writes to a signer, and the language used when the signer names none.
export async function sender(ctx: Context) {
  const service = await sendings(ctx);
  return {
    service,
    by: requireViewer(ctx).id,
    language: shippedFor(ctx.language),
  };
}

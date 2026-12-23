import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import {
  FormsService,
  PublicationService,
  TranslationsService,
} from "./services";

// The services of the request's organisation, each once the guard let the
// viewer in.
export async function formsReader(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:read");
  return new FormsService(mongo);
}

export async function formsManager(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new FormsService(mongo);
}

export async function publisher(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return {
    publication: new PublicationService(mongo),
    by: requireViewer(ctx).id,
  };
}

export async function translator(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new TranslationsService(mongo);
}

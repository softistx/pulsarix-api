import { requirePermission } from "../../core/access";
import type { Context } from "../../http/context";
import {
  FieldsService,
  FieldUsesService,
  GlobalFieldsService,
} from "./services";

// The service of the request's organisation, once the guard let the viewer
// manage its projects.
export async function manager(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new FieldsService(mongo);
}

export async function uses(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new FieldUsesService(mongo);
}

// The organisation's side: its global fields, and turning a project's field
// into one.
export async function globals(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  return new GlobalFieldsService(mongo);
}

export async function makers(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "organisation:manage");
  return new FieldUsesService(mongo);
}

// To choose one for a project: whoever manages projects.
export async function choosers(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new GlobalFieldsService(mongo);
}

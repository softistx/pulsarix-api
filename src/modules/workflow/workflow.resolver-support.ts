import { requirePermission } from "../../core/access";
import type { Context } from "../../http/context";
import { WorkflowService } from "./workflow.service";

// The service of the request's organisation, once the guard let the viewer
// manage its projects.
export async function manager(ctx: Context) {
  const { mongo } = await requirePermission(ctx, "project:manage");
  return new WorkflowService(mongo);
}

import type { DocumentPipelineDeps } from "../documents.deps";
import { documentFileRoutes } from "./files.routes";
import { documentGuard } from "./guard.routes";

// The /media/documents group of `createApp`.
export function documentPipeline(deps: DocumentPipelineDeps) {
  return { guard: documentGuard(deps), routes: documentFileRoutes(deps) };
}
export * from "./signing-file.routes";

import type { MediaDeps, MediaUploads } from "../attachments/public";

// The limit on an account's uploads, shared with the attachments'; none
// without Redis. Never defaulted.
export interface DocumentPipelineDeps extends MediaDeps {
  uploads: MediaUploads | undefined;
}

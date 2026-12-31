import { defineMediaKind } from "@softistx/alxia-media";
import type { ScopedRequestScope } from "../../http/context";
import { MAX_BYTES } from "./documents.errors";
import { kindName } from "./documents.store";

// What routes/guard.routes.ts adds to the context of a /media/documents
// request, once the caller may manage the organisation.
export interface DocumentAccess {
  documents: { scope: ScopedRequestScope };
}

export const documentKind = defineMediaKind<DocumentAccess>({
  name: kindName,
  accept: ["application/pdf"],
  maxBytes: MAX_BYTES,
  // The guard has already asked for `organisation:manage`.
  authorizeWrite: () => true,
  // Served only while a template, a version or a signed sending of the
  // organisation holds the key.
  authorizeRead: async ({ documents }, key) => {
    const { db } = documents.scope.mongo;
    return (
      (await db.documentTemplates.exists({ sourceKey: key })) === true ||
      (await db.documentTemplateVersions.exists({
        $or: [{ sourceKey: key }, { fillableKey: key }],
      })) === true ||
      (await db.documentSendings.exists({ signedFileKey: key })) === true
    );
  },
});

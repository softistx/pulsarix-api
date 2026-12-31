import { mediaRoutes as routesOf } from "@softistx/alxia-media";
import {
  folderOf,
  type MediaDeps,
  noBucket,
  refusalBody,
} from "../../attachments/public";
import { fileTooLarge, fileUnreadable, pdfRefusal } from "../documents.errors";
import { documentKind } from "../documents.kinds";
import { inspectPdf, PdfRefused } from "../documents.pdf";
import { readFile } from "../documents.store";

// PUT /media/documents and GET /media/documents/:key. The PDF is inspected as
// the upload answers; a refused one is removed.
export function documentFileRoutes(deps: MediaDeps) {
  return routesOf([documentKind], {
    bucket: deps.media?.bucket ?? noBucket,
    prefix: "/media",
    keyPrefix: ({ documents }) =>
      folderOf(documents.scope.tenant._id.toHexString()),
    uploaded: async ({ key, contentType, size }, { documents }) => {
      const organisationId = documents.scope.tenant._id.toHexString();
      try {
        const bytes = await readFile(organisationId, key);
        const { pageCount } = await inspectPdf(bytes);
        return { key, size, contentType, pageCount };
      } catch (error) {
        if (error instanceof PdfRefused) throw pdfRefusal(error.problem);
        throw error;
      }
    },
    refusal: (refusal, { reply }) => {
      const failure =
        refusal.code === "too_large"
          ? fileTooLarge()
          : refusal.code === "unsupported_type" || refusal.code === "empty_body"
            ? fileUnreadable()
            : null;
      const answer = failure ? refusalBody(failure) : null;
      return answer ? reply(answer.status, answer.body) : undefined;
    },
  });
}

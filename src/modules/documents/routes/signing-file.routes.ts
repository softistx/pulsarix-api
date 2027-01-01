import { alxia } from "@softistx/alxia";
import { addressKey } from "../../../core/shared/address";
import {
  guardUiServer,
  refusedRead,
  respond,
  secure,
} from "../../../core/shared/public-answer";
import { originNotAllowed } from "../documents.errors";
import type { SigningService } from "../services";

export const SIGNING_FILE_PATH = "/public/signing/file";
export const SIGNING_HEADER = "x-pulsarix-signing";

// GET /public/signing/file: the fillable PDF of one sending, for the signer's
// page. For the UI server only, and the token is a header (never the URL,
// which logs keep). The bytes are read from the private bucket and streamed:
// no URL of it ever leaves.
export function signingFileRoutes(signing: SigningService, log = console.warn) {
  return alxia().all(SIGNING_FILE_PATH, async ({ request, ip }) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return respond(
          405,
          { errors: [] },
          { headers: { ...secure, allow: "GET, HEAD" } },
        );
      }
      guardUiServer(request, originNotAllowed);
      const bytes = await signing.file(
        request.headers.get(SIGNING_HEADER) ?? "",
        addressKey(ip),
      );
      return new Response(
        request.method === "HEAD" ? null : new Uint8Array(bytes),
        {
          headers: {
            ...secure,
            "content-type": "application/pdf",
            "content-length": String(bytes.byteLength),
            "content-disposition": "inline",
          },
        },
      );
    } catch (caught) {
      return refusedRead(caught, log, "signing file read failed");
    }
  });
}

import { alxia } from "@softistx/alxia";
import { GraphQLError } from "graphql";
import { addressKey } from "../../../core/shared/address";
import type { Media } from "../../attachments/public";
import { downloadLinkInvalid, unavailable } from "../intake.errors";
import { pdfSize } from "../intake.files.kinds";
import { reportFileReader } from "../intake.files.read";
import { answerOf, DOWNLOAD_FILES_PATH, respond, secure } from "../intake.http";
import { serverTicketSecret } from "../intake.secret";
import type { PublicIntake } from "../services";
import { readDownload } from "../utils/file-tickets.utils";

// GET (and HEAD) /public/report-files/<ticket>: one report file, by the signed
// link `ClientReportFile.downloadUrl` hands the team (an MCP agent has no
// session headers). The ticket, signed for this purpose alone (an upload
// ticket never opens it), names the organisation, the file's key and the
// rendition, and holds 10 minutes; nothing else is read from the request. A
// damaged, forged or expired ticket is one 403 `download-link-invalid`.
// Counted per address like the other public reads. The bytes come through
// `reportFileReader` (nothing cached, `nosniff`, `sandbox`); a PDF is a download.
export function downloadFileRoutes(
  intake: PublicIntake,
  media: Media | undefined,
  log = console.warn,
) {
  const read = media ? reportFileReader(media) : undefined;
  return alxia().all(
    `${DOWNLOAD_FILES_PATH}/:ticket`,
    async ({ request, ip, params }) => {
      try {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return respond(
            405,
            { errors: [] },
            { headers: { ...secure, allow: "GET, HEAD" } },
          );
        }
        await intake.guardAddress(addressKey(ip));
        if (!read) throw unavailable();
        const claims = readDownload(
          serverTicketSecret(),
          params["ticket"] ?? "",
        );
        if (!claims) throw downloadLinkInvalid();
        const answer = await read(
          request,
          claims,
          claims.size === pdfSize ? { download: "attachment.pdf" } : {},
        );
        for (const [name, value] of Object.entries(secure)) {
          answer.headers.set(name, value);
        }
        return answer;
      } catch (caught) {
        let error: GraphQLError;
        if (caught instanceof GraphQLError) {
          error = caught;
        } else {
          log("report file download failed", caught);
          error = new GraphQLError("Internal error", {
            originalError: caught as Error,
          });
        }
        const { body, status } = answerOf(error, log);
        const retry = error.extensions["retryAfter"] as number | undefined;
        return respond(
          status,
          { errors: [body] },
          {
            headers: {
              ...secure,
              ...(retry !== undefined && { "retry-after": String(retry) }),
            },
          },
        );
      }
    },
  );
}

import { alxia } from "@softistx/alxia";
import type { MediaBucket } from "@softistx/alxia-media";
import { readPublicLogo } from "../../../core/organisations";
import { addressKey } from "../../../core/shared/address";
import {
  guardUiServer,
  refusedRead,
  respond,
  secure,
} from "../../../core/shared/public-answer";
import { localeOfRequest } from "../../../i18n/locale";
import type { PublicSigning } from "../../documents/public";
import { originNotAllowed } from "../intake.errors";
import {
  LINK_HEADER,
  LINK_LOGO_PATH,
  SIGNING_LOGO_HEADER,
  SIGNING_LOGO_PATH,
  TRACKING_HEADER,
  TRACKING_LOGO_PATH,
} from "../intake.http";
import type { PublicIntake } from "../services";
import { linkOrganisation } from "../services/public-link.service";

// GET /public/{link,tracking,signing}/logo: the logo of the organisation
// speaking on a client's page. For the UI server only, like the pages' reads.
// The page's own secret is a header (never the URL, which logs keep) and alone
// names the organisation: each path refuses exactly as its page does, and no
// id or storage key comes in or goes out.
export function publicLogoRoutes(
  intake: PublicIntake,
  signing: PublicSigning,
  bucket: MediaBucket | undefined,
  log = console.warn,
) {
  const logoBehind =
    (
      header: string,
      organisationOf: (secret: string, ip: string) => Promise<string>,
    ) =>
    async ({ request, ip }: { request: Request; ip: string | undefined }) => {
      try {
        if (request.method !== "GET" && request.method !== "HEAD") {
          return respond(
            405,
            { errors: [] },
            { headers: { ...secure, allow: "GET, HEAD" } },
          );
        }
        guardUiServer(request, originNotAllowed);
        localeOfRequest();
        const organisationId = await organisationOf(
          request.headers.get(header) ?? "",
          addressKey(ip),
        );
        const logo = await readPublicLogo(
          intake.deps.core,
          bucket,
          organisationId,
        );
        return new Response(request.method === "HEAD" ? null : logo.bytes, {
          headers: {
            ...secure,
            "content-type": logo.contentType,
            "content-length": String(logo.bytes.byteLength),
            "content-disposition": "inline",
          },
        });
      } catch (caught) {
        return refusedRead(caught, log, "public logo read failed");
      }
    };
  return alxia()
    .all(
      LINK_LOGO_PATH,
      logoBehind(LINK_HEADER, (key, ip) => linkOrganisation(intake, key, ip)),
    )
    .all(
      TRACKING_LOGO_PATH,
      logoBehind(TRACKING_HEADER, (token, ip) =>
        intake.organisationOfTracked(token, ip),
      ),
    )
    .all(
      SIGNING_LOGO_PATH,
      logoBehind(SIGNING_LOGO_HEADER, (token, ip) =>
        signing.organisationOfLink(token, ip),
      ),
    );
}

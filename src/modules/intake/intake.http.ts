import type { GraphQLError } from "graphql";
import { answerOf as publicAnswerOf } from "../../core/shared/public-answer";

export {
  asStatus,
  refusedRead,
  respond,
  type Status,
  secure,
} from "../../core/shared/public-answer";

export const corsHeaders = (origin: string) => ({
  "access-control-allow-origin": origin,
  vary: "Origin",
});

export const answerOf = (
  error: GraphQLError,
  log: (message: string, error: unknown) => void,
) => publicAnswerOf(error, log, "public intake failed");

// The tracking page's thumbnail route and the header its token travels in
// (routes/tracking.routes.ts); the token stays out of the URL, which logs keep.
export const TRACKING_HEADER = "x-pulsarix-tracking";
export const TRACKING_FILES_PATH = "/public/tracking/files";
// The signed read link of a report file (routes/downloads.routes.ts), what
// `ClientReportFile.downloadUrl` hands an agent that has no session headers.
export { DOWNLOAD_FILES_PATH } from "./utils/file-tickets.utils";
// The identified reporter's thumbnails (routes/requests.routes.ts), read with
// the identity token and the key, as the live stream is.
export const REQUEST_FILES_PATH = "/public/requests/files";
export const LIVE_REQUESTS_PATH = "/public/live/requests";
// The current handler's picture of one request (routes/avatar.routes.ts):
// `/public/requests/<requestId>/handler-avatar`, never an account id.
export const REQUEST_PATH = "/public/requests";
export const HANDLER_AVATAR = "handler-avatar";
// The logo a client's page shows (routes/logo.routes.ts), one path per page,
// each read with that page's secret in its header.
export const LINK_LOGO_PATH = "/public/link/logo";
export const LINK_HEADER = "x-pulsarix-link";
export const TRACKING_LOGO_PATH = "/public/tracking/logo";
export const SIGNING_LOGO_PATH = "/public/signing/logo";
export const SIGNING_LOGO_HEADER = "x-pulsarix-signing";

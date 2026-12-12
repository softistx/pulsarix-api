import { alxia } from "@softistx/alxia";
import { clientHeader } from "../../../http/csrf";
import { originNotAllowed, reportNotFound } from "../intake.errors";
import {
  corsHeaders,
  HANDLER_AVATAR,
  REQUEST_PATH,
  respond,
  secure,
  TRACKING_HEADER,
} from "../intake.http";
import type { PublicIntake } from "../services";
import {
  handlerAccountOf,
  openSession,
  ownedReport,
  reportOf,
} from "../services";
import { callerOf, keyOf, preflight, refusal } from "./requests.http";

// The picture of an account, as the Clavix picture handler answers it.
export type PictureReader = (
  request: Request,
  accountId: string,
) => Promise<Response>;

// GET /public/requests/<requestId>/handler-avatar?key=...&v=...: the picture
// of the member now handling the reporter's request. The reporter proves the
// request is theirs as everywhere on the public surface (the identity header
// with the key, or the tracking header from the UI server), the route finds
// the handler itself, and no account id is in the URL or the answer. 404 for
// a request of another reporter, an organisation standing in, a member with no
// picture: the same answer, so the widget shows initials. `v` only busts the
// cache.
export function handlerAvatarRoutes(
  intake: PublicIntake,
  picture: PictureReader,
  log = console.warn,
) {
  return alxia().all(
    `${REQUEST_PATH}/:id/${HANDLER_AVATAR}`,
    async ({ request, ip, params }) => {
      const caller = callerOf(request, ip);
      try {
        if (request.method === "OPTIONS")
          return await preflight(intake, request, ip);
        if (request.method !== "GET" && request.method !== "HEAD") {
          return respond(
            405,
            { errors: [] },
            { headers: { ...secure, allow: "GET, HEAD, OPTIONS" } },
          );
        }
        const token = request.headers.get(TRACKING_HEADER);
        let owned: Awaited<ReturnType<typeof ownedReport>>;
        let mongo: Awaited<ReturnType<typeof openSession>>["mongo"];
        if (token) {
          // The UI server's credential: no Origin, the client header, and the
          // token must open this very request.
          if (request.headers.get("origin") !== null) throw originNotAllowed();
          if (!request.headers.get(clientHeader)?.trim())
            throw reportNotFound();
          const found = await reportOf(intake, token);
          if (found.report.id !== params["id"]) throw reportNotFound();
          ({ mongo } = found);
          owned = found.report;
        } else {
          const session = await openSession(intake, keyOf(request), caller);
          ({ mongo } = session);
          owned = await ownedReport(
            session.mongo,
            session.reporter,
            params["id"] ?? "",
          );
        }
        const accountId = await handlerAccountOf(mongo, owned);
        if (!accountId) throw reportNotFound();
        const answer = await picture(request, accountId);
        const headers = new Headers(answer.headers);
        for (const [name, value] of Object.entries(secure)) {
          headers.set(name, value);
        }
        if (caller.origin) {
          for (const [name, value] of Object.entries(
            corsHeaders(caller.origin),
          )) {
            headers.set(name, value);
          }
        }
        return new Response(answer.body, { status: answer.status, headers });
      } catch (caught) {
        return refusal(caught, caller, log);
      }
    },
  );
}

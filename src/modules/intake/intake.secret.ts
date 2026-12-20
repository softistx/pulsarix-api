import { createHmac } from "node:crypto";
import { env } from "../../config/env";

// The key the upload tickets are signed with: INTAKE_TICKET_SECRET, else a
// key derived from API_PROXY_SECRET (always set in production), else a fixed
// development one.
export const serverTicketSecret = () =>
  env.INTAKE_TICKET_SECRET ??
  createHmac(
    "sha256",
    env.API_PROXY_SECRET ?? "pulsarix development ticket secret",
  )
    .update("pulsarix intake upload ticket")
    .digest("hex");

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

// The key the public forms' captcha challenges are signed with: derived from the
// ticket secret under a label of its own.
export const serverCaptchaSecret = () =>
  createHmac("sha256", serverTicketSecret())
    .update("pulsarix public form captcha")
    .digest("hex");

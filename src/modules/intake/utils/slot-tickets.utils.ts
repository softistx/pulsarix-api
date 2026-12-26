import type { WidgetKeyDocument } from "../models";
import { type CheckedFile, newSlot } from "../rules/files-input.rules";
import { PENDING_SLOT_MINUTES } from "../rules/uploads.rules";
import { signTicket } from "./tickets.utils";

// One ticket per declared file, in the order declared: the widget PUTs the
// file to `/public/media/report-files/<slot>` with the ticket in
// `x-pulsarix-ticket` (routes/uploads.routes.ts).
export interface FileTicket {
  slot: string;
  role: CheckedFile["role"];
  ticket: string;
  expiresAt: Date;
}

// When a ticket (and its pending slot) stops being good.
export const ticketExpiry = (now: Date) =>
  new Date(now.getTime() + PENDING_SLOT_MINUTES * 60_000);

export function ticketFor(
  secret: string,
  key: Pick<WidgetKeyDocument, "organisationId" | "_id">,
  reportId: string,
  slot: string,
  file: CheckedFile,
  decoy: boolean,
  expiresAt: Date,
  tracking = false,
): FileTicket {
  return {
    slot,
    role: file.role,
    expiresAt,
    ticket: signTicket(secret, {
      organisationId: key.organisationId.toHexString(),
      keyId: key._id.toHexString(),
      reportId,
      slot,
      type: file.type,
      size: file.size,
      expiresAt: expiresAt.getTime(),
      decoy,
      ...(tracking && { tracking }),
    }),
  };
}

// A bot's tickets: signed like the others, naming slots nobody made; their
// PUT stores nothing (services/uploads.service.ts).
export function decoyTickets(
  secret: string,
  key: WidgetKeyDocument,
  reportId: string,
  files: CheckedFile[],
  expiresAt: Date,
  tracking = false,
): FileTicket[] {
  return files.map((file) =>
    ticketFor(
      secret,
      key,
      reportId,
      newSlot(),
      file,
      true,
      expiresAt,
      tracking,
    ),
  );
}

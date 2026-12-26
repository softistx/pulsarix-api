import type { ObjectId } from "mongodb";
import type { ReportFileRole, WidgetKeyDocument } from "../models";
import type { CheckedFile } from "../rules/files-input.rules";
import { type FileTicket, ticketFor } from "../utils/slot-tickets.utils";
import type { IntakeMongo } from "./submit.service";

// The upload tickets a report hands out (plan §17, A12): one per declared
// file, signed (utils/tickets.utils.ts), and, for a real report, one pending slot
// per file in the organisation's database.

// The pending slots of a report, one per file, and their tickets. A reply's
// files (A16) are stored with the role `reply` and the message they belong to;
// the ticket still carries the declared role.
export async function reserveSlots(
  secret: string,
  mongo: IntakeMongo,
  key: WidgetKeyDocument,
  report: { _id: ObjectId; id: string },
  files: CheckedFile[],
  expiresAt: Date,
  // `messageId`: a reply's files. `tracking`: tickets only the UI server PUTs
  // (no `Origin`), the tracking page's and a public link's.
  options?: { messageId?: ObjectId; tracking?: boolean },
): Promise<FileTicket[]> {
  const tickets: FileTicket[] = [];
  for (const file of files) {
    const slot = await mongo.db.clientReportFiles.create({
      reportId: report._id,
      role: (options?.messageId ? "reply" : file.role) satisfies ReportFileRole,
      messageId: options?.messageId ?? null,
      fileName: file.name,
      mime: file.type,
      size: file.size,
      storageKey: null,
      previewKey: null,
      width: null,
      height: null,
      state: "pending",
      expiresAt,
      claimedAt: null,
    });
    tickets.push(
      ticketFor(
        secret,
        key,
        report.id,
        slot.id,
        file,
        false,
        expiresAt,
        options?.tracking === true,
      ),
    );
  }
  return tickets;
}

import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../../core/shared/actors";

export const sendingState = z.enum([
  "sent",
  "opened",
  "signed",
  "declined",
  "expired",
  "cancelled",
]);
export type SendingState = z.infer<typeof sendingState>;

export const mailKind = z.enum(["invitation", "reminder"]);
export type MailKind = z.infer<typeof mailKind>;

// Who gets the signed file: the signer and the member who sent it.
export const copyRecipient = z.enum(["signer", "sender"]);
export type CopyRecipient = z.infer<typeof copyRecipient>;

// A person outside the organisation who is asked to sign.
const signer = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string(),
  language: z.string(),
});
export type Signer = z.infer<typeof signer>;

// One document sent to sign, made from a published version of a template. A
// list of signers, so several can be added later: exactly one is accepted now.
export const documentSendings = defineCollection({
  name: "documentSendings",
  schema: z.object({
    _id: id(),
    templateId: objectId(),
    versionId: objectId(),
    versionNumber: z.number().int().min(1),
    // The template's name when it was sent.
    documentName: z.string(),
    signers: z.array(signer).min(1),
    // What the sender wrote to the signer, for the invitation e-mail alone.
    message: z.string().nullable().default(null),
    state: sendingState,
    // The SHA-256 of the secret of every link that works: a reminder adds one.
    linkHashes: z.array(z.string()).default([]),
    // The number of the last e-mail asked for, and that e-mail while it waits.
    mailNo: z.number().int().min(1),
    pendingMail: z
      .object({ no: z.number().int().min(1), kind: mailKind })
      .nullable()
      .default(null),
    sentAt: z.date(),
    expiresAt: z.date(),
    openedAt: z.date().nullable().default(null),
    declinedAt: z.date().nullable().default(null),
    declineReason: z.string().nullable().default(null),
    expiredAt: z.date().nullable().default(null),
    cancelledAt: z.date().nullable().default(null),
    remindedAt: z.date().nullable().default(null),
    signedAt: z.date().nullable().default(null),
    // The signed file, evidence page included, and the SHA-256 of the source,
    // of the filled pages and of that file.
    signedFileKey: z.string().nullable().default(null),
    sourceSha256: z.string().nullable().default(null),
    filledSha256: z.string().nullable().default(null),
    signedSha256: z.string().nullable().default(null),
    // Who still waits for a copy of the signed file.
    pendingCopies: z.array(copyRecipient).default([]),
    // The one reminder the server sends on its own.
    autoRemindedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  actors,
  indexes: [
    { key: { linkHashes: 1 }, name: "documentSendings_link" },
    { key: { state: 1, expiresAt: 1 }, name: "documentSendings_due" },
    { key: { templateId: 1 }, name: "documentSendings_template" },
    { key: { createdAt: -1, _id: -1 }, name: "documentSendings_listing" },
    { key: { "pendingMail.no": 1 }, name: "documentSendings_pendingMail" },
    { key: { signedFileKey: 1 }, name: "documentSendings_file" },
    { key: { pendingCopies: 1 }, name: "documentSendings_copies" },
  ],
});
export type DocumentSendingDocument = ReadDocumentOf<typeof documentSendings>;

import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";

export const eventKind = z.enum([
  "created",
  "mailed",
  "reminded",
  "resent",
  "opened",
  "signed",
  "declined",
  "expired",
  "cancelled",
]);
export type EventKind = z.infer<typeof eventKind>;

// What happened to a sending, appended and never changed: who (an account, or
// null for the signer and the server), when, and the signer's address. No
// token, ever.
export const documentEvents = defineCollection({
  name: "documentEvents",
  schema: z.object({
    _id: id(),
    sendingId: objectId(),
    kind: eventKind,
    at: z.date(),
    by: z.string().nullable().default(null),
    ip: z.string().nullable().default(null),
  }),
  indexes: [
    { key: { sendingId: 1, at: 1, _id: 1 }, name: "documentEvents_sending" },
  ],
});
export type DocumentEventDocument = ReadDocumentOf<typeof documentEvents>;

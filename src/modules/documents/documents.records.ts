import type { ObjectId } from "mongodb";
import type { DocumentsMongo } from "./documents.mongo";
import type { EventKind } from "./models";

export interface Happened {
  kind: EventKind;
  at: Date;
  // The member who did it; absent for the signer and the server.
  by?: string | null;
  // The signer's address, for what the signer did.
  ip?: string | null;
}

// One state change of a sending and its event, or neither: a single write on
// the condition `where`, so two tabs or two workers cannot apply two of them.
// False when the sending no longer meets it.
export function moveSending(
  mongo: DocumentsMongo,
  sendingId: ObjectId,
  where: Record<string, unknown>,
  patch: Record<string, unknown>,
  event: Happened,
): Promise<boolean> {
  return mongo.transaction(async (tx) => {
    const changed = await tx.db.documentSendings.updateMany(
      { ...where, _id: sendingId } as never,
      patch as never,
    );
    if (changed === 0) return false;
    await tx.db.documentEvents.create({
      sendingId,
      kind: event.kind,
      at: event.at,
      by: event.by ?? null,
      ip: event.ip ?? null,
    });
    return true;
  });
}

// The e-mail left: it waits no longer. Another one asked for meanwhile stays.
export function recordSent(
  mongo: DocumentsMongo,
  sendingId: ObjectId,
  mail: number,
  at: Date,
) {
  return moveSending(
    mongo,
    sendingId,
    { "pendingMail.no": mail },
    { pendingMail: null },
    { kind: "mailed", at },
  );
}

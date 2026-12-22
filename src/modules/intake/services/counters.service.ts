import type { ObjectId } from "mongodb";
import type { CoreMongo } from "../../../config/db";
import type { RefusalReason } from "../rules/refusals.rules";

type KeysCollection = Pick<CoreMongo, "db">["db"]["widgetKeys"];

// One more file stored on the key, or one more refusal under `reason`.
export async function countOnKey(
  keys: Pick<KeysCollection, "raw">,
  keyId: ObjectId,
  what: { upload: true } | { refusal: RefusalReason },
) {
  await keys.raw.updateOne(
    { _id: keyId },
    {
      $inc:
        "upload" in what ? { uploads: 1 } : { [`refusals.${what.refusal}`]: 1 },
    },
  );
}

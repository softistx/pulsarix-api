import { defineCollection, type ReadDocumentOf } from "@softistx/mongo";
import { z } from "zod";

// One document the organisation's form writes all change, so that two
// transactions that check the same limit or name conflict and one retries.
export const formLocks = defineCollection({
  name: "formLocks",
  schema: z.object({ _id: z.literal("forms"), token: z.string() }),
});
export type FormLockDocument = ReadDocumentOf<typeof formLocks>;

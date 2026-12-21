import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { actors } from "../../core/shared/actors";

// What a link says of its two ends (plan §20.7): `blocks` (the `from` issue
// blocks the `to` one), `duplicates` (`from` duplicates `to`), `relatesTo`
// (symmetric).
export const linkKind = z.enum(["blocks", "duplicates", "relatesTo"]);
export type LinkKind = z.infer<typeof linkKind>;

// A link between two issues of the organisation, in any of its projects,
// stored once and read from both sides. A symmetric kind is stored with its
// smaller id first (links.utils.ts `ends`), so the unique index also refuses
// its reverse.
export const issueLinks = defineCollection({
  name: "issueLinks",
  schema: z.object({
    _id: id(),
    kind: linkKind,
    fromId: objectId(),
    toId: objectId(),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { fromId: 1, toId: 1, kind: 1 },
      unique: true,
      name: "issueLinks_fromToKind",
    },
    { key: { toId: 1 }, name: "issueLinks_toId" },
  ],
});
export type IssueLinkDocument = ReadDocumentOf<typeof issueLinks>;

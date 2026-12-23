import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { accountId, actors } from "../../../core/shared/actors";
import { formDefinition } from "./definition.model";
import { humanSource } from "./form-translations.model";

// What a form looked like when it was published. Never updated nor deleted:
// requests refer to it, even once the form is gone.
export const formVersions = defineCollection({
  name: "formVersions",
  schema: z.object({
    _id: id(),
    formId: objectId(),
    projectId: objectId(),
    number: z.number().int().min(1),
    definition: formDefinition,
    // The texts of the definition that were automatic ones.
    automatic: z.array(humanSource).default([]),
    publishedAt: z.date(),
    publishedBy: accountId,
  }),
  actors,
  indexes: [
    {
      key: { formId: 1, number: 1 },
      unique: true,
      name: "formVersions_formIdNumberUnique",
    },
  ],
});
export type FormVersionDocument = ReadDocumentOf<typeof formVersions>;

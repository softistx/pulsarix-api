import { z } from "zod";
import { fieldKind } from "../../fields/public";

// The form a request was sent with, as sent: labels are kept, so the request
// stays readable whatever the form and the project's fields become.

const requestAnswer = z.object({
  fieldId: z.string(),
  source: z.enum([
    "title",
    "description",
    "type",
    "impact",
    "email",
    "attachments",
    "custom",
  ]),
  group: z.string().nullable(),
  label: z.string(),
  // Null for a predefined field: its value is in the request's own property.
  kind: fieldKind.nullable(),
  // The form does not draw the field: the host page fills it.
  hidden: z.boolean(),
  fromHost: z.boolean(),
  text: z.string().nullable(),
  number: z.number().nullable(),
  date: z.date().nullable(),
  options: z.array(z.object({ id: z.string(), label: z.string() })),
});
export type RequestAnswer = z.infer<typeof requestAnswer>;

export const requestForm = z.object({
  formId: z.string(),
  versionId: z.string(),
  versionNumber: z.number().int(),
  name: z.string(),
  // In the form's order.
  answers: z.array(requestAnswer),
});
export type RequestForm = z.infer<typeof requestForm>;

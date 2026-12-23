import { z } from "zod";
import { type FieldIssue, invalid } from "../../../core/shared/errors";
import { shippedFor } from "../../../i18n/shipped";
import { MAX_TEXT } from "../../fields/public";
import { reportImpact, reportType } from "../models";
import { stripControl } from "../utils/text.utils";

// The fill time under which a form was not filled by a person (Q10).
export const MIN_FILL_MS = 3_000;
export const METADATA_BYTES = 2_048;

const text = (max: number) =>
  z
    .string()
    .transform((value) => stripControl(value).trim())
    .pipe(z.string().min(1).max(max));

// A form has at most 30 fields.
const MAX_ANSWERS = 30;
const MAX_CHOSEN = 50;

const formAnswer = z.object({
  fieldId: z.string().max(100),
  text: z
    .string()
    .transform((value) => stripControl(value).trim())
    .pipe(z.string().max(MAX_TEXT))
    .nullish(),
  number: z.number().nullish(),
  date: z.string().max(40).nullish(),
  optionIds: z.array(z.string().max(100)).max(MAX_CHOSEN).nullish(),
  fromHost: z.boolean().nullish(),
});
export type FormAnswer = z.output<typeof formAnswer>;

export const submitInput = z.object({
  title: text(200),
  // Optional: absent, null or blank is stored as an empty text.
  description: z
    .string()
    .nullish()
    .transform((value) => stripControl(value ?? "").trim())
    .pipe(z.string().max(10_000)),
  email: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.union([z.literal(""), z.email().max(254)]))
    .nullish(),
  pageUrl: z.string().max(2_048).nullish(),
  // A visitor's locale never refuses a report: the closest shipped language.
  locale: z
    .string()
    .max(255)
    .nullish()
    .transform((tag) => (tag ? shippedFor(tag) : tag)),
  impact: reportImpact.nullish(),
  type: reportType.nullish(),
  metadata: z
    .array(
      z.object({
        key: text(64),
        value: z.string().transform(stripControl).pipe(z.string().max(512)),
      }),
    )
    .max(20)
    .nullish(),
  website: z.string().max(1_000).nullish(),
  // The version of the key's form the reporter answered, and their answers.
  formVersionId: z.string().max(100).nullish(),
  answers: z.array(formAnswer).max(MAX_ANSWERS).nullish(),
  filledInMs: z.number().int().min(0),
  files: z
    .array(
      z.object({
        role: z.enum(["screenshot", "file"]),
        name: z.string(),
        type: z.string(),
        size: z.number().int(),
      }),
    )
    .nullish(),
});

export type SubmitInput = z.input<typeof submitInput>;
// What the input parses to.
export type SubmittedReport = z.output<typeof submitInput>;

// The zod issues as the API's field refusals.
export function refused(error: z.ZodError): never {
  const issues: FieldIssue[] = error.issues.map((issue) => ({
    path: issue.path.join("."),
    code:
      issue.code === "too_big"
        ? "validation.errors.too-long"
        : issue.code === "too_small"
          ? "validation.errors.required"
          : "validation.errors.invalid",
    ...(issue.code === "too_big" && { params: { max: Number(issue.maximum) } }),
  }));
  throw invalid(issues);
}

// A page URL as http(s) without credentials, query or fragment; null for anything else.
export function pageUrlOf(given: string | null | undefined): string | null {
  if (!given) return null;
  try {
    const url = new URL(given);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.href.slice(0, 2_048);
  } catch {
    return null;
  }
}

// The metadata's size in bytes (keys and values), refused past its limit.
export function checkMetadata(metadata: { key: string; value: string }[]) {
  const bytes = metadata.reduce(
    (sum, { key, value }) =>
      sum + Buffer.byteLength(key) + Buffer.byteLength(value),
    0,
  );
  if (bytes > METADATA_BYTES) {
    throw invalid([
      {
        path: "metadata",
        code: "validation.errors.too-long",
        params: { max: METADATA_BYTES },
      },
    ]);
  }
}

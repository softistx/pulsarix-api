import type { FieldIssue } from "../../../core/shared/errors";
import type { DocumentField } from "../models";
import { MAX_FIELDS } from "./templates.rules";

// `/public/graphql` takes 128 KB: these hold a whole signature under it.
export const MAX_TEXT = 200;
export const MAX_LONG_TEXT = 2000;
export const MAX_ALL_TEXT = 8000;
export const MAX_PICTURE_BYTES = 64 * 1024;
export const MAX_PICTURE_WIDTH = 2000;
export const MAX_PICTURE_HEIGHT = 1000;

// The largest signed file a mail carries: the service refuses messages over
// 10 MB once encoded.
export const MAX_ATTACHMENT = 7 * 1024 * 1024;

// The attached file's name, from the document's: no path, no control
// character.
export function attachmentName(documentName: string) {
  const name = documentName
    .replace(/[\p{Cc}\p{Cf}/\\:*?"<>|]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return `${name || "document"}.pdf`;
}

export interface ValueInput {
  fieldId: string;
  value: string;
}

type Code = FieldIssue["code"];

const tidy = (value: string) =>
  value.replace(/\r\n?/g, "\n").replace(/\t/g, " ").trim();

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function textCode(
  field: DocumentField,
  value: string,
  draws: (text: string) => boolean,
): Code | null {
  const long = field.kind === "long_text";
  if (value.length > (long ? MAX_LONG_TEXT : MAX_TEXT)) {
    return "validation.errors.too-long";
  }
  if (!long && value.includes("\n")) return "validation.errors.invalid";
  return draws(value) ? null : "documents.errors.unsupported-characters";
}

// Why a value given for a field is refused, or null.
function valueCode(
  field: DocumentField,
  value: string,
  draws: (text: string) => boolean,
): Code | null {
  const invalid = "validation.errors.invalid";
  if (field.kind === "signature") return invalid;
  if (field.kind === "date") return isDate(value) ? null : invalid;
  if (field.kind === "checkbox") {
    if (value !== "true" && value !== "false") return invalid;
    return field.required && value === "false"
      ? "validation.errors.required"
      : null;
  }
  if (field.kind === "choice") {
    if (!field.options.includes(value)) return invalid;
    return draws(value) ? null : "documents.errors.unsupported-characters";
  }
  return textCode(field, value, draws);
}

const totalText = (
  fields: readonly DocumentField[],
  values: ReadonlyMap<string, string>,
) =>
  fields.reduce(
    (total, { id, kind }) =>
      kind === "text" || kind === "long_text"
        ? total + (values.get(id)?.length ?? 0)
        : total,
    0,
  );

// What the signer typed, against the fields of the version they were sent.
// Every problem at once: a field's under `values.<field id>`, a value naming no
// field under `values.<position>.fieldId`. A blank value is no value.
export function checkValues(
  fields: readonly DocumentField[],
  inputs: readonly ValueInput[],
  draws: (text: string) => boolean,
) {
  const values = new Map<string, string>();
  const issues: FieldIssue[] = [];
  const refuse = (path: string, code: Code) => issues.push({ path, code });
  if (inputs.length > MAX_FIELDS) {
    refuse("values", "validation.errors.too-long");
    return { issues, values };
  }
  const byId = new Map(fields.map((field) => [field.id, field]));
  const given = new Set<string>();
  inputs.forEach(({ fieldId, value }, i) => {
    const field = byId.get(fieldId);
    if (!field) {
      refuse(`values.${i}.fieldId`, "validation.errors.invalid");
      return;
    }
    const path = `values.${field.id}`;
    if (given.has(field.id)) refuse(path, "validation.errors.invalid");
    given.add(field.id);
    const text = tidy(value);
    if (!text) return;
    const code = valueCode(field, text, draws);
    if (code) refuse(path, code);
    else values.set(field.id, text);
  });
  const refused = new Set(issues.map(({ path }) => path));
  for (const { id, kind, required } of fields) {
    const path = `values.${id}`;
    if (!required || kind === "signature") continue;
    if (values.has(id) || refused.has(path)) continue;
    refuse(path, "validation.errors.required");
  }
  if (totalText(fields, values) > MAX_ALL_TEXT) {
    refuse("values", "validation.errors.too-long");
  }
  return { issues, values };
}

const PNG = [137, 80, 78, 71, 13, 10, 26, 10];

// The chunks of a PNG, or null when it is not a whole one: a decoder given a
// cut file may never end.
function chunksOf(bytes: Buffer) {
  if (!PNG.every((byte, i) => bytes[i] === byte)) return null;
  const chunks: { type: string; start: number; length: number }[] = [];
  let at = PNG.length;
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    if (at + 12 + length > bytes.length) return null;
    chunks.push({ type, start: at + 8, length });
    if (type === "IEND") return chunks;
    at += 12 + length;
  }
  return null;
}

// The size a still PNG declares, read before anything is decoded. An animation
// or a second header would make the decoder allocate what was not checked.
function pictureSize(bytes: Buffer) {
  const chunks = chunksOf(bytes);
  const [header, ...rest] = chunks ?? [];
  if (header?.type !== "IHDR" || header.length !== 13) return null;
  if (rest.some(({ type }) => ["IHDR", "acTL", "fcTL"].includes(type))) {
    return null;
  }
  return {
    width: bytes.readUInt32BE(header.start),
    height: bytes.readUInt32BE(header.start + 4),
  };
}

// The signature's picture from its base64, or why it is refused.
export function readPicture(
  base64: string,
): { bytes: Uint8Array } | { code: Code } {
  const long = "validation.errors.too-long";
  const invalid = "validation.errors.invalid";
  if (base64.length > Math.ceil(MAX_PICTURE_BYTES / 3) * 4) {
    return { code: long };
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return { code: invalid };
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_PICTURE_BYTES) return { code: long };
  const size = pictureSize(bytes);
  if (!size || size.width < 1 || size.height < 1) return { code: invalid };
  if (size.width > MAX_PICTURE_WIDTH || size.height > MAX_PICTURE_HEIGHT) {
    return { code: "validation.errors.out-of-range" };
  }
  return { bytes };
}

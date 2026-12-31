import { describe, expect, test } from "bun:test";
import { flatPng, png } from "~/media";
import type { DocumentField } from "../models";
import {
  attachmentName,
  checkValues,
  MAX_ALL_TEXT,
  MAX_LONG_TEXT,
  MAX_PICTURE_BYTES,
  MAX_TEXT,
  readPicture,
  type ValueInput,
} from "./signing.rules";

const field = (
  id: string,
  kind: DocumentField["kind"],
  extra: Partial<DocumentField> = {},
): DocumentField => ({
  id,
  kind,
  label: id,
  page: 0,
  x: 0,
  y: 0,
  width: 0.2,
  height: 0.1,
  required: false,
  options: [],
  ...extra,
});

const fields = [
  field("name", "text", { required: true }),
  field("notes", "long_text"),
  field("when", "date"),
  field("agree", "checkbox", { required: true }),
  field("plan", "choice", { options: ["Basic", "Full"] }),
  field("sign", "signature", { required: true }),
];

const draws = (text: string) => !text.includes("☃");

const check = (values: Record<string, string> | ValueInput[]) =>
  checkValues(
    fields,
    Array.isArray(values)
      ? values
      : Object.entries(values).map(([fieldId, value]) => ({ fieldId, value })),
    draws,
  );

const problems = (values: Record<string, string> | ValueInput[]) =>
  Object.fromEntries(check(values).issues.map((i) => [i.path, i.code]));

const invalid = "validation.errors.invalid";
const required = "validation.errors.required";
const tooLong = "validation.errors.too-long";
const unsupported = "documents.errors.unsupported-characters";
const given = { name: "Ada", agree: "true" };

describe("checkValues", () => {
  test("keeps what is given, trimmed, and leaves blanks out", () => {
    const { issues, values } = check({
      ...given,
      name: "  Ada\tLovelace ",
      notes: "one\r\ntwo",
      when: "2028-02-29",
      plan: "Full",
    });
    expect(issues).toEqual([]);
    expect(Object.fromEntries(values)).toEqual({
      name: "Ada Lovelace",
      agree: "true",
      notes: "one\ntwo",
      when: "2028-02-29",
      plan: "Full",
    });
    expect(check({ ...given, notes: "   " }).values.has("notes")).toBe(false);
  });

  test("reports every problem at once, each at its field", () => {
    expect(
      problems([
        { fieldId: "when", value: "2026-02-30" },
        { fieldId: "agree", value: "false" },
        { fieldId: "plan", value: "Other" },
        { fieldId: "sign", value: "x" },
        { fieldId: "ghost", value: "x" },
        { fieldId: "notes", value: "a" },
        { fieldId: "notes", value: "b" },
      ]),
    ).toEqual({
      "values.when": invalid,
      "values.agree": required,
      "values.plan": invalid,
      "values.sign": invalid,
      "values.4.fieldId": invalid,
      "values.notes": invalid,
      "values.name": required,
    });
    expect(problems({ name: " " })).toEqual({
      "values.name": required,
      "values.agree": required,
    });
    expect(problems({ ...given, agree: "yes" })).toEqual({
      "values.agree": invalid,
    });
  });

  test("limits lengths, lines and what can be drawn", () => {
    expect(problems({ ...given, name: "a".repeat(MAX_TEXT + 1) })).toEqual({
      "values.name": tooLong,
    });
    expect(
      problems({ ...given, notes: "a".repeat(MAX_LONG_TEXT + 1) }),
    ).toEqual({ "values.notes": tooLong });
    expect(problems({ ...given, name: "a\nb" })).toEqual({
      "values.name": invalid,
    });
    expect(problems({ ...given, name: "Ada ☃" })).toEqual({
      "values.name": unsupported,
    });
  });

  test("limits all the text together, and the number of values", () => {
    const many = Array.from({ length: 5 }, (_, i) =>
      field(`n${i}`, "long_text"),
    );
    const inputs = many.map(({ id }) => ({
      fieldId: id,
      value: "a".repeat(MAX_ALL_TEXT / 4),
    }));
    expect(checkValues(many, inputs, draws).issues).toEqual([
      { path: "values", code: tooLong },
    ]);
    const flood = Array.from({ length: 101 }, () => ({
      fieldId: "name",
      value: "a",
    }));
    expect(check(flood).issues).toEqual([{ path: "values", code: tooLong }]);
  });
});

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

// A PNG whose header claims a size its pixels never held.
function claiming(width: number, height: number) {
  const bytes = Buffer.from(png(2, 2));
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

describe("readPicture", () => {
  test("reads a PNG within the limits", () => {
    expect(readPicture(base64(png(300, 100)))).toHaveProperty("bytes");
  });

  test("refuses a size from the header alone", () => {
    const outOfRange = { code: "validation.errors.out-of-range" } as const;
    expect(readPicture(base64(claiming(100_000, 100_000)))).toEqual(outOfRange);
    expect(readPicture(base64(flatPng(2001, 10)))).toEqual(outOfRange);
    expect(readPicture(base64(flatPng(10, 1001)))).toEqual(outOfRange);
  });

  test("refuses what is not a whole still PNG", () => {
    const whole = png(20, 20);
    const twice = Buffer.concat([
      whole.slice(0, 33),
      whole.slice(8, 33),
      whole.slice(33),
    ]);
    for (const bytes of [
      new TextEncoder().encode("not a picture"),
      whole.slice(0, whole.length - 20),
      claiming(0, 10),
      twice,
    ]) {
      expect(readPicture(base64(bytes))).toEqual({ code: invalid });
    }
    expect(readPicture("data:image/png;base64,AAAA")).toEqual({
      code: invalid,
    });
  });

  test("refuses more bytes than the limit", () => {
    const big = new Uint8Array(MAX_PICTURE_BYTES + 1);
    expect(readPicture(base64(big))).toEqual({ code: tooLong });
  });
});

test("attachmentName keeps no path or control character", () => {
  expect(attachmentName("Lease / 2026\n")).toBe("Lease 2026.pdf");
  expect(attachmentName("../..")).toBe(".. ...pdf");
  expect(attachmentName("\u0000")).toBe("document.pdf");
});

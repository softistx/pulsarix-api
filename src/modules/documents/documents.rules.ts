import type { FieldIssue } from "../../core/shared/errors";
import type { DocumentField, FieldKind } from "./documents.model";

export const MAX_FIELDS = 100;
export const MAX_TEMPLATES = 200;
export const MAX_OPTIONS = 50;
export const MAX_NAME = 120;
export const MAX_LABEL = 200;

// A field id becomes the PDF field's name: no dot, which would nest it.
const FIELD_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface FieldInput {
  id: string;
  kind: FieldKind;
  label?: string | null | undefined;
  required?: boolean | null | undefined;
  options?: readonly string[] | null | undefined;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

// A field as stored: texts trimmed, options only on a choice.
export const shapedField = (input: FieldInput): DocumentField => ({
  id: input.id,
  kind: input.kind,
  label: input.label?.trim() ?? "",
  required: input.required ?? false,
  options:
    input.kind === "choice"
      ? (input.options ?? []).map((option) => option.trim())
      : [],
  page: input.page,
  x: input.x,
  y: input.y,
  width: input.width,
  height: input.height,
});

// The fractions come from a browser's arithmetic: a box touching the edge may
// pass 1 by a rounding error.
const EPSILON = 1e-9;

const inside = (start: number, size: number) =>
  start >= 0 && size > 0 && start + size <= 1 + EPSILON;

function optionIssues(options: readonly string[], path: string): FieldIssue[] {
  const seen = new Set<string>();
  return options.flatMap((option, i): FieldIssue[] => {
    const repeated = seen.has(option);
    seen.add(option);
    return option && !repeated
      ? []
      : [{ path: `${path}.options.${i}`, code: "validation.errors.invalid" }];
  });
}

// What a draft may not hold, each problem on its path.
export function draftIssues(
  fields: readonly DocumentField[],
  pageCount: number,
): FieldIssue[] {
  const ids = new Set<string>();
  return fields.flatMap((field, i) => {
    const path = `fields.${i}`;
    const issues = optionIssues(field.options, path);
    const invalid = (key: string) =>
      issues.push({
        path: `${path}.${key}`,
        code: "validation.errors.invalid",
      });
    if (!FIELD_ID.test(field.id) || ids.has(field.id)) invalid("id");
    ids.add(field.id);
    if (field.page < 0 || field.page >= pageCount) invalid("page");
    if (!inside(field.x, field.width)) invalid("x");
    if (!inside(field.y, field.height)) invalid("y");
    return issues;
  });
}

// What a draft may hold and a published version may not: every field is
// labelled and every choice offers something.
export const publicationIssues = (
  fields: readonly DocumentField[],
): FieldIssue[] =>
  fields.flatMap((field, i): FieldIssue[] => [
    ...(field.label
      ? []
      : [
          {
            path: `fields.${i}.label`,
            code: "validation.errors.required" as const,
          },
        ]),
    ...(field.kind === "choice" && field.options.length === 0
      ? [
          {
            path: `fields.${i}.options`,
            code: "validation.errors.required" as const,
          },
        ]
      : []),
  ]);

export const hasSignature = (fields: readonly DocumentField[]) =>
  fields.some((field) => field.kind === "signature");

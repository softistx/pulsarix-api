import type { FieldIssue } from "../../../core/shared/errors";
import type { FormBlock, FormGroup } from "../models";

// A group's blocks among its questions: `order` says where each one sits, and
// `fields` keeps the questions in that same relative order.

export const MAX_BLOCKS = 20;
export const BLOCK_TEXT = 2000;

// What was stored before blocks holds neither member.
export const blocksOf = (group: FormGroup): FormBlock[] => group.blocks ?? [];

export const orderOf = (group: FormGroup): string[] =>
  group.order ?? group.fields.map((field) => field.id);

// The order of a save that sends none: each block stays just above the question
// it was above, in `stored`, among those the group still has; one with no such
// question stays at the end, as does a block the stored order does not name.
export function keptOrder(
  stored: string[],
  questions: string[],
  blocks: string[],
): string[] {
  const asked = new Set(questions);
  const left = new Set(blocks);
  const above = new Map<string | null, string[]>();
  let next: string | null = null;
  for (const id of stored.toReversed()) {
    if (asked.has(id)) next = id;
    else if (left.delete(id)) {
      const here = above.get(next) ?? [];
      above.set(next, [id, ...here]);
    }
  }
  return [
    ...questions.flatMap((id) => [...(above.get(id) ?? []), id]),
    ...(above.get(null) ?? []),
    ...blocks.filter((id) => left.has(id)),
  ];
}

// `order` lists the group's questions and blocks once each, the questions as
// `fields` holds them.
function listsAll(group: FormGroup): boolean {
  const order = orderOf(group);
  const questions = group.fields.map((field) => field.id);
  const blocks = new Set(blocksOf(group).map((block) => block.id));
  // A question id given twice is already refused as such.
  if (new Set(questions).size !== questions.length) return true;
  if (order.length !== questions.length + blocks.size) return false;
  if (new Set(order).size !== order.length) return false;
  const asked = order.filter((id) => !blocks.has(id));
  return Bun.deepEquals(asked, questions);
}

function blockIssues(block: FormBlock, idPattern: RegExp): FieldIssue[] {
  const at = `blocks.${block.id}`;
  const params = { id: block.id };
  const invalid = (path: string): FieldIssue => ({
    path: `${at}.${path}`,
    code: "validation.errors.invalid",
    params,
  });
  const long = block.texts.some((text) => text.label.length > BLOCK_TEXT);
  return [
    ...(idPattern.test(block.id) ? [] : [invalid("id")]),
    ...(block.kind !== "callout" && block.tone ? [invalid("tone")] : []),
    ...(block.kind === "separator" && block.texts.length > 0
      ? [invalid("texts")]
      : []),
    ...(long
      ? [
          {
            path: `${at}.texts`,
            code: "validation.errors.too-long" as const,
            params: { max: BLOCK_TEXT, ...params },
          },
        ]
      : []),
  ];
}

// A block's id is no other block's, question's or group's.
function takenIds(groups: FormGroup[]): FieldIssue[] {
  const taken = new Set(
    groups.flatMap((group) => [
      group.id,
      ...group.fields.map((field) => field.id),
    ]),
  );
  return groups.flatMap(blocksOf).flatMap(({ id }) => {
    const twice = taken.has(id);
    taken.add(id);
    return twice
      ? [
          {
            path: `blocks.${id}.id`,
            code: "forms.errors.duplicate" as const,
            params: { id },
          },
        ]
      : [];
  });
}

export function blockSetIssues(
  groups: FormGroup[],
  idPattern: RegExp,
): FieldIssue[] {
  return [
    ...takenIds(groups),
    ...groups.flatMap((group): FieldIssue[] => [
      ...blocksOf(group).flatMap((block) => blockIssues(block, idPattern)),
      ...(listsAll(group)
        ? []
        : [
            {
              path: `groups.${group.id}.order`,
              code: "validation.errors.invalid" as const,
              params: { id: group.id },
            },
          ]),
    ]),
  ];
}

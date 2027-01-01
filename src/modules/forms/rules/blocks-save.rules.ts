import type { FormBlock, FormGroup } from "../models";
import { blocksOf, keptOrder, orderOf } from "./blocks.rules";

// A save's blocks and order. Left out, the blocks are the stored ones of the
// group, and a left out order keeps each one's place.
export function withBlocks<Sent>(
  group: FormGroup,
  input: { blocks?: Sent[] | null; order?: string[] | null },
  stored: FormGroup | undefined,
  blockOf: (block: Sent) => FormBlock,
): FormGroup {
  const blocks = input.blocks?.map(blockOf) ?? (stored ? blocksOf(stored) : []);
  const order =
    input.order ??
    keptOrder(
      stored ? orderOf(stored) : [],
      group.fields.map((field) => field.id),
      blocks.map((block) => block.id),
    );
  return { ...group, blocks, order };
}

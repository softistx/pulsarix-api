import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";

// The forms a key is given, in the order given. A malformed id or one given
// twice is refused at `formIds.<index>`.
export function distinctFormIds(given: readonly string[]): ObjectId[] {
  const ids = given.map((id, index) => idOrInvalid(id, `formIds.${index}`));
  const seen = new Set<string>();
  for (const [index, id] of ids.entries()) {
    const hex = id.toHexString();
    if (seen.has(hex)) {
      const code = "validation.errors.invalid";
      throw invalid([{ path: `formIds.${index}`, code }]);
    }
    seen.add(hex);
  }
  return ids;
}

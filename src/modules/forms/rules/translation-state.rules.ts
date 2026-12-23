import {
  translationState as stateOf,
  type TranslationState,
} from "@softistx/ai-core/translate";

export { sourceHash, type TranslationState } from "@softistx/ai-core/translate";

// The package asks for a whole stored translation; only these two decide.
export const translationState = (
  stored: { origin: "automatic" | "human"; sourceHash: string } | null,
  source: string,
): TranslationState =>
  stateOf(stored && { path: "", text: "", ...stored }, source);

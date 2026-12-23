import { createHash } from "node:crypto";

// Temporary, until @softistx/ai-core/translate is published: its `sourceHash`
// and `translationState`, with the same hash and state names.

export function sourceHash(source: string): string {
  return createHash("sha256").update(source.trim()).digest("hex").slice(0, 32);
}

export type TranslationState = "missing" | "current" | "outdated" | "to-review";

// A changed source makes an automatic text outdated and a person's to-review.
export function translationState(
  stored: { origin: "automatic" | "human"; sourceHash: string } | null,
  source: string,
): TranslationState {
  if (!stored) return "missing";
  if (stored.sourceHash === sourceHash(source)) return "current";
  return stored.origin === "human" ? "to-review" : "outdated";
}

import type { ObjectId } from "mongodb";
import { idOrInvalid } from "../../core/shared/ids";

// The mention markers of a body: `@[Label](id)`, as @softistx/material's
// MentionTextareaField keeps them. The label is display text and the id comes
// from the client, so the id is only ever a claim to check.
const MARKER = /@\[[^\]\n]*\]\(([^)\s]*)\)/g;

// The distinct ids the markers of `body` name, in order of appearance.
export function mentionedIds(body: string): string[] {
  const seen = new Set<string>();
  for (const match of body.matchAll(MARKER)) {
    const id = match[1];
    if (id) seen.add(id);
  }
  return [...seen];
}

// The body with each marker reduced to its label (`@Ada`): what is shown to
// someone who must not learn the ids the markers carry (the tracking page).
export const withoutMarkers = (body: string): string =>
  body.replace(/@\[([^\]\n]*)\]\([^)\s]*\)/g, "@$1");

// The project a caller names, parsed: null when it names none, invalid-input
// on `projectId` when it is not an id.
export function wantedProject(projectId?: string | null): ObjectId | null {
  return typeof projectId === "string"
    ? idOrInvalid(projectId, "projectId")
    : null;
}

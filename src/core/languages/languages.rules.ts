import { isShipped } from "../../i18n/shipped";
import { type FieldIssue, invalid } from "../shared/errors";

export const unshipped = (path: string, language: string): FieldIssue => ({
  path,
  code: "languages.errors.unshipped",
  params: { language },
});

// Refuses a language an input names that the product does not ship (unknown, or
// retired).
export function requireShipped(path: string, language: string): void {
  if (!isShipped(language)) throw invalid([unshipped(path, language)]);
}

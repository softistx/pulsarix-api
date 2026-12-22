// The reasons a widget key counts a refusal under (A13): the file traffic's
// refusals, by the slug of their code (`intake.errors.<slug>`). A closed list,
// so a caller cannot grow a key's document with names of its own; any other
// refusal (a foreign origin, an unknown key, a 500) is not counted.
export const refusalReasons = [
  "attachments-disabled",
  "too-many-files",
  "files-too-large",
  "file-unsupported-type",
  "file-undecodable",
  "file-too-large",
  "file-too-many-pixels",
  "quarantine-full",
  "ticket-invalid",
  "ticket-expired",
  "ticket-used",
  "upload-mismatch",
  "too-many-requests",
] as const;
export type RefusalReason = (typeof refusalReasons)[number];

const PREFIX = "intake.errors.";

// The countable reason of an error code, or null.
export function reasonOf(code: unknown): RefusalReason | null {
  if (typeof code !== "string" || !code.startsWith(PREFIX)) return null;
  const slug = code.slice(PREFIX.length);
  return (refusalReasons as readonly string[]).includes(slug)
    ? (slug as RefusalReason)
    : null;
}

// An issue key (`ABC-12`) as its project key and number; null when it is not
// of that form. Case and surrounding spaces are ignored.
export function splitIssueKey(
  key: string,
): { projectKey: string; number: number } | null {
  const match = /^(.+)-(\d{1,9})$/.exec(key.trim().toUpperCase());
  if (!match?.[1] || !match[2]) return null;
  return { projectKey: match[1], number: Number(match[2]) };
}

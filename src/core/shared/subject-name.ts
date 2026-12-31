const MAX_NAME = 60;

// A name as an e-mail subject may carry it, for mail sent to people outside the
// team: one line, no control or direction characters, nothing a mail client
// turns into a link (a scheme, a domain, an IPv4 address), at most 60
// characters. An ordinary name comes through unchanged.
export function subjectName(name: string): string {
  const plain = name
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/:(?=\/\/)/g, "[:]")
    .replace(
      /(?<=[\p{L}\p{M}\p{N}_-])[.\u3002\uff0e\uff61](?=\p{L}{2})/gu,
      "[.]",
    )
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (ip) => ip.replaceAll(".", "[.]"));
  const characters = Array.from(plain);
  return characters.length > MAX_NAME
    ? `${characters
        .slice(0, MAX_NAME - 1)
        .join("")
        .trimEnd()}…`
    : plain;
}

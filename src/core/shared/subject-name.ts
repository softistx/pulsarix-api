const MAX_NAME = 60;

const HIDDEN = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

// Nothing a mail client turns into a link: a scheme, a domain, an IPv4 address.
const unlinked = (text: string) =>
  text
    .replace(/:(?=\/\/)/g, "[:]")
    .replace(
      /(?<=[\p{L}\p{M}\p{N}_-])[.\u3002\uff0e\uff61](?=\p{L}{2})/gu,
      "[.]",
    )
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (ip) => ip.replaceAll(".", "[.]"));

// A name as an e-mail subject may carry it, for mail sent to people outside the
// team: one line, no control or direction characters, no link, at most 60
// characters. An ordinary name comes through unchanged.
export function subjectName(name: string): string {
  const plain = unlinked(
    name
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
      .replace(HIDDEN, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  const characters = Array.from(plain);
  return characters.length > MAX_NAME
    ? `${characters
        .slice(0, MAX_NAME - 1)
        .join("")
        .trimEnd()}…`
    : plain;
}

// A longer text as the body of such a mail may carry it: its lines kept, no
// control or direction characters, no link.
export const bodyText = (text: string) =>
  unlinked(
    text
      .replace(/\r\n?|[\p{Zl}\p{Zp}]/gu, "\n")
      .replace(/[^\P{Cc}\n]/gu, " ")
      .replace(HIDDEN, ""),
  );

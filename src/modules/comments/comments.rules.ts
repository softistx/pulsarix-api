import type { TextFormat } from "../issues/public";
import { withoutMarkers } from "./comments.utils";

// Private-use characters that stand for a mention while the markdown is read,
// so that no `_` or `*` of its label is taken for emphasis.
const HELD = /(\d+)/g;
const RESERVED = /[]/g;
const MENTION = /@\[[^\]\n]*\]\([^)\s]*\)/g;

// The address is shown only when it leads out of the app and says more than
// the text does.
const linked = (text: string, href: string) => {
  if (!/^(https?|mailto):/i.test(href) || href === text) return text;
  return text ? `${text} (${href})` : href;
};

const block = (text: string) => `\n${text.trimEnd()}\n\n`;

const callbacks: Bun.markdown.RenderCallbacks = {
  heading: block,
  paragraph: block,
  blockquote: block,
  code: block,
  html: block,
  table: block,
  hr: () => "\n\n",
  tr: (cells) => `${cells.slice(0, -3)}\n`,
  th: (cell) => `${cell} | `,
  td: (cell) => `${cell} | `,
  list: (items, { depth }) => `\n${items}${depth === 0 ? "\n" : ""}`,
  listItem: (text, { index, depth, ordered, start, checked }) => {
    const bullet = ordered ? `${(start ?? 1) + index}.` : "-";
    const task = checked === undefined ? "" : checked ? "[x] " : "[ ] ";
    const content = text.replace(/^\n+/, "").trimEnd();
    return `${"  ".repeat(depth)}${bullet} ${task}${content}\n`;
  },
  link: (text, { href }) => linked(text, href),
  image: (alt, { src }) => linked(alt, src),
};

function markdownAsText(body: string): string {
  const mentions: string[] = [];
  const held = body.replace(RESERVED, "").replace(MENTION, (marker) => {
    mentions.push(withoutMarkers(marker));
    return `${mentions.length - 1}`;
  });
  return Bun.markdown
    .render(held, callbacks)
    .replace(HELD, (_, at) => mentions[Number(at)] ?? "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// A comment's body as someone who must see neither markdown marks nor the ids
// of mentions reads it. Markdown that shows nothing (a lone rule) is kept as
// typed, rather than an empty reply.
export function readableText(comment: {
  body: string;
  format?: TextFormat | undefined;
}): string {
  return withoutMarkers(
    (comment.format === "markdown" && markdownAsText(comment.body)) ||
      comment.body,
  );
}

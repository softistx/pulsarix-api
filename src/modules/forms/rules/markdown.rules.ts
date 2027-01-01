// The Markdown subset of a block's text: paragraphs, line breaks, bulleted and
// numbered lists, bold, italic and links. Everything else, HTML included, is
// plain text, and nothing here makes HTML. It imports nothing: the studio, the
// widget and the printed document copy this file, like the conditions.

export type MarkdownInline =
  | { type: "text"; text: string }
  | { type: "break" }
  | { type: "bold"; children: MarkdownInline[] }
  | { type: "italic"; children: MarkdownInline[] }
  | { type: "link"; href: string; children: MarkdownInline[] };

export type MarkdownNode =
  | { type: "paragraph"; children: MarkdownInline[] }
  | { type: "list"; ordered: false; items: MarkdownInline[][] }
  | {
      type: "list";
      ordered: true;
      // The first item's number.
      start: number;
      items: MarkdownInline[][];
    };

// `[label](url)`. Neither part can run into the next link's, so a scan stays
// linear on any input.
const LINK = /\[([^[\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;
const SAFE_URL = /^(https?:\/\/|mailto:|tel:)[^\p{Cc}]+$/iu;
const WORD = /[\p{L}\p{N}]/u;
const SPACE = /\s/;
const BULLET = /^ {0,3}[-*+][ \t]+(\S.*)$/;
const NUMBERED = /^ {0,3}(\d{1,9})[.)][ \t]+(\S.*)$/;
const CONTINUED = /^(?: {2,}|\t)/;

interface Frame {
  // The delimiter that opened it; empty for the text itself.
  mark: string;
  nodes: MarkdownInline[];
}

const wraps = (mark: string) => (mark.length === 2 ? "bold" : "italic");

function addText(nodes: MarkdownInline[], text: string) {
  const last = nodes.at(-1);
  if (last?.type === "text") last.text += text;
  else if (text) nodes.push({ type: "text", text });
}

// Frames above `depth` were never closed: their delimiter is text again.
function unwind(frames: Frame[], depth: number) {
  while (frames.length > depth) {
    const { mark, nodes } = frames.pop() as Frame;
    const into = (frames.at(-1) as Frame).nodes;
    addText(into, mark);
    for (const node of nodes) {
      if (node.type === "text") addText(into, node.text);
      else into.push(node);
    }
  }
}

// A delimiter closes after a non-space and opens before one; `_` inside a word
// is a letter like any other.
function flanks(source: string, at: number, length: number) {
  const before = source[at - 1] ?? " ";
  const after = source[at + length] ?? " ";
  const under = source[at] === "_";
  return {
    opens: !SPACE.test(after) && !(under && WORD.test(before)),
    closes: !SPACE.test(before) && !(under && WORD.test(after)),
  };
}

// Reads the delimiter run at `at` and returns how much of it was used. A mark is
// open at most once, so at most four frames are ever open.
function delimiter(source: string, at: number, frames: Frame[]): number {
  const char = source[at] as string;
  let run = 1;
  while (run < 3 && source[at + run] === char) run += 1;
  const closed = frames.findLastIndex(
    ({ mark }) =>
      mark[0] === char && (run === 3 || mark.length === Math.min(run, 2)),
  );
  const open = frames[closed];
  if (open && flanks(source, at, open.mark.length).closes) {
    if (open.nodes.length > 0 || closed < frames.length - 1) {
      unwind(frames, closed + 1);
      frames.pop();
      const children = open.nodes;
      (frames.at(-1) as Frame).nodes.push({ type: wraps(open.mark), children });
      return open.mark.length;
    }
  }
  const mark = char.repeat(Math.min(run, 2));
  const free = !frames.some((frame) => frame.mark === mark);
  if (free && flanks(source, at, mark.length).opens) {
    frames.push({ mark, nodes: [] });
  } else addText((frames.at(-1) as Frame).nodes, mark);
  return mark.length;
}

// The links that may be followed, by where they start. An image is none.
function linksOf(source: string) {
  return new Map(
    [...source.matchAll(LINK)]
      .filter(
        (found) =>
          source[found.index - 1] !== "!" && SAFE_URL.test(found[2] as string),
      )
      .map((found) => [found.index, found]),
  );
}

function inline(source: string, linked = true): MarkdownInline[] {
  const links = linked ? linksOf(source) : new Map<number, RegExpExecArray>();
  const root: Frame = { mark: "", nodes: [] };
  const frames = [root];
  let at = 0;
  while (at < source.length) {
    const char = source[at] as string;
    const nodes = (frames.at(-1) as Frame).nodes;
    const link = links.get(at);
    if (link) {
      const [whole, label = "", href = ""] = link;
      nodes.push({ type: "link", href, children: inline(label, false) });
      at += whole.length;
    } else if (char === "*" || char === "_") {
      at += delimiter(source, at, frames);
    } else {
      if (char === "\n") nodes.push({ type: "break" });
      else addText(nodes, char);
      at += 1;
    }
  }
  unwind(frames, 1);
  return root.nodes;
}

type Draft =
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; start: number | null; items: string[][] };

// The list item a line starts; `start` is null on a bullet.
function itemOf(line: string) {
  const numbered = NUMBERED.exec(line);
  if (numbered) {
    return { start: Number(numbered[1]), text: numbered[2] as string };
  }
  const bullet = BULLET.exec(line);
  return bullet ? { start: null, text: bullet[1] as string } : null;
}

function drafts(source: string): Draft[] {
  const found: Draft[] = [];
  let blank = true;
  for (const line of source.split(/\r\n?|\n/)) {
    const last = found.at(-1);
    const item = itemOf(line);
    const text = line.trim();
    if (!text) {
      blank = true;
      continue;
    }
    if (item) {
      const same =
        last?.type === "list" &&
        (last.start === null) === (item.start === null);
      if (same) last.items.push([item.text.trim()]);
      else {
        const items = [[item.text.trim()]];
        found.push({ type: "list", start: item.start, items });
      }
    } else if (!blank && last?.type === "paragraph") last.lines.push(text);
    else if (!blank && last?.type === "list" && CONTINUED.test(line)) {
      last.items.at(-1)?.push(text);
    } else found.push({ type: "paragraph", lines: [text] });
    blank = false;
  }
  return found;
}

export function parseMarkdown(source: string): MarkdownNode[] {
  return drafts(source).map((draft): MarkdownNode => {
    if (draft.type === "paragraph") {
      return { type: "paragraph", children: inline(draft.lines.join("\n")) };
    }
    const items = draft.items.map((lines) => inline(lines.join("\n")));
    return draft.start === null
      ? { type: "list", ordered: false, items }
      : { type: "list", ordered: true, start: draft.start, items };
  });
}

// The rich text of a form's block as a document prints it: runs in the four
// faces of the font, a link followed by its address, and lines cut to a width.
import type { MarkdownInline } from "../../forms/public";
import { wrapped } from "./wrapping.rules";

export type Face = "regular" | "bold" | "italic" | "boldItalic";

// Text in one face; a line break is the text "\n".
export interface Span {
  text: string;
  face: Face;
}

// One run of a printed line, `x` from the line's start.
export interface Segment extends Span {
  x: number;
}

export type Widths = (text: string, face: Face) => number;

const within = (face: Face, added: "bold" | "italic"): Face =>
  face === "regular" || face === added ? added : "boldItalic";

const plain = (nodes: readonly MarkdownInline[]): string =>
  nodes
    .map((node) => {
      if (node.type === "text") return node.text;
      return node.type === "break" ? " " : plain(node.children);
    })
    .join("");

// The address, unless the link's text already is it.
function addressOf(href: string, label: string) {
  const text = label.trim();
  const bare = href.replace(/^(mailto|tel):/i, "");
  return text === href || text === bare ? "" : ` (${href})`;
}

export function spansOf(
  nodes: readonly MarkdownInline[],
  face: Face = "regular",
): Span[] {
  return nodes.flatMap((node): Span[] => {
    switch (node.type) {
      case "text":
        return [{ text: node.text.replace(/[^\S\n]+/g, " "), face }];
      case "break":
        return [{ text: "\n", face }];
      case "link": {
        const address = addressOf(node.href, plain(node.children));
        const label = spansOf(node.children, face);
        return address ? [...label, { text: address, face }] : label;
      }
      default:
        return spansOf(node.children, within(face, node.type));
    }
  });
}

// A word may change face midway: `**bold**,` is one word of two spans.
function wordsOf(spans: readonly Span[]): Span[][][] {
  const lines: Span[][][] = [[]];
  let word: Span[] = [];
  const end = () => {
    if (word.length > 0) lines.at(-1)?.push(word);
    word = [];
  };
  for (const { text, face } of spans) {
    for (const part of text.split(/([ \n])/)) {
      if (part === " " || part === "\n") end();
      if (part === "\n") lines.push([]);
      else if (part && part !== " ") word.push({ text: part, face });
    }
  }
  end();
  return lines;
}

// A word as it fits: whole, or cut between characters over several lines.
function cutWord(word: Span[], width: number, widthOf: Widths): Span[][] {
  const total = word.reduce((sum, s) => sum + widthOf(s.text, s.face), 0);
  if (total <= width) return [word];
  return word.flatMap(({ text, face }) =>
    wrapped(text, width, (line) => widthOf(line, face)).map((part) => [
      { text: part, face },
    ]),
  );
}

// Adds a word's spans after `x`, joining the runs of a same face.
function append(
  line: Segment[],
  word: Span[],
  x: number,
  space: string,
  widthOf: Widths,
) {
  let end = x;
  let before = space;
  for (const { text, face } of word) {
    const last = line.at(-1);
    if (last?.face === face) {
      last.text += before + text;
      end = last.x + widthOf(last.text, face);
    } else {
      const at = end + (before ? widthOf(before, face) : 0);
      // The space stays in the run it follows, so copied text keeps its words.
      if (last) last.text += before;
      line.push({ text, face, x: at });
      end = at + widthOf(text, face);
    }
    before = "";
  }
  return end;
}

// The printed lines of a text: it breaks where asked and where it is too wide.
export function richLines(
  spans: readonly Span[],
  width: number,
  widthOf: Widths,
): Segment[][] {
  return wordsOf(spans).flatMap((words) => {
    const lines: Segment[][] = [[]];
    let end = 0;
    for (const whole of words) {
      for (const word of cutWord(whole, width, widthOf)) {
        const line = lines.at(-1) as Segment[];
        const space = line.length > 0 ? " " : "";
        const taken = word.reduce(
          (sum, s) => sum + widthOf(s.text, s.face),
          space ? widthOf(space, word[0]?.face ?? "regular") : 0,
        );
        if (line.length > 0 && end + taken > width) {
          lines.push([]);
          end = append(lines.at(-1) as Segment[], word, 0, "", widthOf);
        } else end = append(line, word, end, space, widthOf);
      }
    }
    return lines;
  });
}

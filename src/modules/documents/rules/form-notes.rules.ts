// A form's blocks as a document prints them, between its questions.
import { textFor } from "../../../i18n/chain";
import {
  blocksOf,
  type FormBlock,
  type FormGroup,
  type MarkdownNode,
  orderOf,
  parseMarkdown,
} from "../../forms/public";
import { type Face, spansOf } from "./form-rich.rules";
import { cut, printable } from "./form-shapes.rules";
import type { FormWords } from "./form-template.rules";

export type CalloutTone = "info" | "warning" | "important";

export interface FormNote {
  // How many questions of its section come before it.
  after: number;
  kind: FormBlock["kind"];
  // The word that names a callout's tone; empty for the others.
  word: string;
  body: MarkdownNode[];
}

export interface BlockName {
  blockId: string;
  text: string;
}

export const inlinesOf = (node: MarkdownNode) =>
  node.type === "list" ? node.items : [node.children];

// A heading is plain text; the others are written in the Markdown subset.
function bodyOf(block: FormBlock, words: FormWords): MarkdownNode[] {
  const { language, mainLanguage } = words;
  const source = printable(
    textFor(block.texts, language, mainLanguage) ?? "",
  ).trim();
  if (!source) return [];
  if (block.kind !== "heading") return parseMarkdown(source);
  const text = source.replace(/\s+/g, " ");
  return [{ type: "paragraph", children: [{ type: "text", text }] }];
}

const shortText = (body: readonly MarkdownNode[]) =>
  cut(
    body
      .flatMap(inlinesOf)
      .map((inline) =>
        spansOf(inline)
          .map((span) => span.text)
          .join(""),
      )
      .join(" ")
      .replace(/\s+/g, " "),
  );

function noteOf(
  block: FormBlock,
  words: FormWords,
  after: number,
): FormNote | null {
  const { kind } = block;
  const body = kind === "separator" ? [] : bodyOf(block, words);
  if (kind !== "separator" && body.length === 0) return null;
  const word = kind === "callout" ? words.callouts[block.tone ?? "info"] : "";
  return { after, kind, word, body };
}

// The blocks of a group, each placed among the questions the document kept
// (`printed`, their ids), and those among them shown on a condition.
export function notesOf(
  group: FormGroup,
  words: FormWords,
  printed: ReadonlySet<string>,
) {
  const blocks = new Map(blocksOf(group).map((block) => [block.id, block]));
  const notes: FormNote[] = [];
  const conditional: BlockName[] = [];
  let after = 0;
  for (const id of orderOf(group)) {
    const block = blocks.get(id);
    if (!block) {
      if (printed.has(id)) after += 1;
      continue;
    }
    const note = noteOf(block, words, after);
    if (!note) continue;
    notes.push(note);
    const conditions = [group, block].some(
      (one) => (one.condition?.rules.length ?? 0) > 0,
    );
    if (conditions && note.kind !== "separator") {
      conditional.push({ blockId: id, text: shortText(note.body) });
    }
  }
  return { notes, conditional };
}

// The face a note's own words are set in, whatever the text asks.
export const baseFace = (kind: FormNote["kind"]): Face =>
  kind === "heading" ? "bold" : "regular";

// The faces the notes are written with, besides the regular one.
export function facesOf(notes: readonly FormNote[]): Face[] {
  const faces = notes.flatMap((note) => [
    ...(note.word ? ["bold" as const] : []),
    ...note.body
      .flatMap(inlinesOf)
      .flatMap((inline) => spansOf(inline, baseFace(note.kind)))
      .map((span) => span.face),
  ]);
  return [...new Set(faces)].filter((face) => face !== "regular");
}

export const noteTexts = (note: FormNote): string[] => [
  note.word,
  ...note.body
    .flatMap(inlinesOf)
    .flatMap((inline) => spansOf(inline).map((span) => span.text)),
];

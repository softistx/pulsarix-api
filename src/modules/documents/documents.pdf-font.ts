// The one font the module writes with, in its four faces, and what it can
// draw. Used by the PDF port alone.
import fontkit from "@pdf-lib/fontkit";
import bold from "./fonts/NotoSans-Bold.ttf" with { type: "file" };
import boldItalic from "./fonts/NotoSans-BoldItalic.ttf" with { type: "file" };
import italic from "./fonts/NotoSans-Italic.ttf" with { type: "file" };
import regular from "./fonts/NotoSans-Regular.ttf" with { type: "file" };
import type { Face } from "./rules/form-rich.rules";

const FILES: Record<Face, string> = { regular, bold, italic, boldItalic };

export const fontBytes = (face: Face = "regular") =>
  Bun.file(new URL(FILES[face], import.meta.url)).arrayBuffer();

// The code points a face draws.
export async function pointsOf(face: Face): Promise<Set<number>> {
  const font = fontkit.create(new Uint8Array(await fontBytes(face)));
  return new Set((font as unknown as { characterSet: number[] }).characterSet);
}

// The face a run is written in: its own, or the regular one when its own lacks
// one of its characters. Texts are checked against the regular face alone.
export const faceDrawing = (
  text: string,
  face: Face,
  held: ReadonlySet<number>,
): Face =>
  [...text].every((character) => held.has(character.codePointAt(0) as number))
    ? face
    : "regular";

interface Glyphs {
  hasGlyphForCodePoint(codePoint: number): boolean;
}

let loaded: Promise<Glyphs> | undefined;

const glyphs = () => {
  loaded ??= fontBytes().then(
    (bytes) => fontkit.create(new Uint8Array(bytes)) as unknown as Glyphs,
  );
  return loaded;
};

// Whether the font draws every character of a text; a line break is layout.
export async function drawable(): Promise<(text: string) => boolean> {
  const held = await glyphs();
  return (text) =>
    [...text].every(
      (character) =>
        character === "\n" ||
        held.hasGlyphForCodePoint(character.codePointAt(0) as number),
    );
}

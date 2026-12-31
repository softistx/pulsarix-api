// The one font the module writes with, and what it can draw. Used by the PDF
// port alone.
import fontkit from "@pdf-lib/fontkit";
import font from "./fonts/NotoSans-Regular.ttf" with { type: "file" };

export const fontBytes = () =>
  Bun.file(new URL(font, import.meta.url)).arrayBuffer();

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

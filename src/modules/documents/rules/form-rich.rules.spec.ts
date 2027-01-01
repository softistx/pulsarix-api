import { describe, expect, test } from "bun:test";
import { parseMarkdown } from "../../forms/public";
import { type Face, richLines, type Span, spansOf } from "./form-rich.rules";

const spans = (source: string, face?: Face) => {
  const [node] = parseMarkdown(source);
  return node?.type === "paragraph" ? spansOf(node.children, face) : [];
};

// One point per character, whatever the face.
const widthOf = (text: string) => text.length;

const printed = (given: Span[], width: number) =>
  richLines(given, width, widthOf).map((line) =>
    line.map((segment) => segment.text),
  );

describe("spansOf", () => {
  test("names the face of bold, italic and both", () => {
    expect(spans("a **b** *c* ***d***").map((s) => [s.text, s.face])).toEqual([
      ["a ", "regular"],
      ["b", "bold"],
      [" ", "regular"],
      ["c", "italic"],
      [" ", "regular"],
      ["d", "boldItalic"],
    ]);
    expect(spans("*a*", "bold")).toEqual([{ text: "a", face: "boldItalic" }]);
  });

  test("keeps a line break", () => {
    expect(spans("a\nb").map((s) => s.text)).toEqual(["a", "\n", "b"]);
  });

  test("follows a link's text with its address, once when it is it", () => {
    const text = (source: string) =>
      spans(source)
        .map((s) => s.text)
        .join("");
    expect(text("[the guide](https://example.com/g)")).toBe(
      "the guide (https://example.com/g)",
    );
    expect(text("[https://example.com](https://example.com)")).toBe(
      "https://example.com",
    );
    expect(text("[a@example.com](mailto:a@example.com)")).toBe("a@example.com");
  });
});

describe("richLines", () => {
  test("wraps between words, and places each face after the last", () => {
    const given = spans("one **two** three four");
    expect(printed(given, 9)).toEqual([["one ", "two"], ["three"], ["four"]]);
    const [first] = richLines(given, 9, widthOf);
    expect(first?.map((s) => s.x)).toEqual([0, 4]);
  });

  test("never parts a word that changes face midway", () => {
    expect(printed(spans("abc **def**, g"), 7)).toEqual([
      ["abc"],
      ["def", ", g"],
    ]);
  });

  test("breaks where asked and cuts a word wider than the line", () => {
    expect(printed(spans("ab\ncd"), 20)).toEqual([["ab"], ["cd"]]);
    expect(printed(spans("abcdefgh"), 3)).toEqual([["abc"], ["def"], ["gh"]]);
  });
});

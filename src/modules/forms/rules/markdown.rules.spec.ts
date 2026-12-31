import { describe, expect, test } from "bun:test";
import {
  type MarkdownInline,
  type MarkdownNode,
  parseMarkdown,
} from "./markdown.rules";

// A tree written short: `**[..]`, `*[..]`, `<href>[..]`, `/` for a break.
const written = (nodes: MarkdownInline[]): string =>
  nodes
    .map((node) => {
      if (node.type === "text") return node.text;
      if (node.type === "break") return "/";
      const inside = `[${written(node.children)}]`;
      if (node.type === "link") return `<${node.href}>${inside}`;
      return `${node.type === "bold" ? "B" : "I"}${inside}`;
    })
    .join("");

const read = (source: string) =>
  parseMarkdown(source).map((node: MarkdownNode) => {
    if (node.type === "paragraph") return written(node.children);
    const head = node.ordered ? `ol${node.start}` : "ul";
    return `${head}(${node.items.map(written).join("|")})`;
  });

describe("parseMarkdown", () => {
  test("splits paragraphs and keeps line breaks", () => {
    expect(read("one\ntwo\r\n\r\n\nthree")).toEqual(["one/two", "three"]);
    expect(read("  \n ")).toEqual([]);
    expect(parseMarkdown("a\nb")).toEqual([
      {
        type: "paragraph",
        children: [
          { type: "text", text: "a" },
          { type: "break" },
          { type: "text", text: "b" },
        ],
      },
    ]);
  });

  test("reads bold and italic, nested too", () => {
    expect(read("**a** *b* __c__ _d_")).toEqual(["B[a] I[b] B[c] I[d]"]);
    expect(read("***a***")).toEqual(["B[I[a]]"]);
    expect(read("**a _b_ c**")).toEqual(["B[a I[b] c]"]);
  });

  test("leaves what closes nothing as text", () => {
    for (const source of [
      "**a",
      "a*",
      "2 * 3 * 4",
      "a_file_name",
      "** a **",
      "****",
    ]) {
      expect(read(source)).toEqual([source]);
    }
    expect(read("*a **b*")).toEqual(["I[a **b]"]);
  });

  test("reads bulleted and numbered lists", () => {
    expect(read("- a\n* b\n+ **c**")).toEqual(["ul(a|b|B[c])"]);
    expect(read("3. a\n4) b\n\nafter")).toEqual(["ol3(a|b)", "after"]);
    expect(read("Intro:\n- a\n  more\nout\n1. b")).toEqual([
      "Intro:",
      "ul(a/more)",
      "out",
      "ol1(b)",
    ]);
    expect(read("-a\n1.b")).toEqual(["-a/1.b"]);
  });

  test("reads links to safe addresses only", () => {
    expect(read("[a **b**](https://example.com/x_(y)?q=_z_)")).toEqual([
      "<https://example.com/x_(y)?q=_z_>[a B[b]]",
    ]);
    expect(read("[m](mailto:a@example.com) [t](tel:+10000)")).toEqual([
      "<mailto:a@example.com>[m] <tel:+10000>[t]",
    ]);
    expect(read("[u](HTTP://example.com)")).toEqual([
      "<HTTP://example.com>[u]",
    ]);
    for (const source of [
      "[a](javascript:alert(1))",
      "[a](data:text/html,x)",
      "[a](//example.com)",
      "[a](/path)",
      "[a](https://)",
      "![a](https://example.com/i.png)",
    ]) {
      expect(read(source)).toEqual([source]);
    }
  });

  test("keeps everything else as plain text", () => {
    for (const source of [
      "<script>alert(1)</script>",
      "<a href='x'>y</a>",
      "# Title",
      "`code`",
      "> quote",
    ]) {
      expect(read(source)).toEqual([source]);
    }
  });

  test("ends quickly on 2000 hostile characters", () => {
    const hostile = [
      "*",
      "_",
      "*a",
      "a*",
      "**_",
      "[",
      "](",
      "[a](",
      "[a](h(",
      "[a](https://(",
      "- ",
      "*a _b **c __d ",
      "\n-",
    ].map((part) => part.repeat(2000).slice(0, 2000));
    const started = performance.now();
    for (const source of hostile) parseMarkdown(source);
    parseMarkdown(`[a](${"x".repeat(1996)}`);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

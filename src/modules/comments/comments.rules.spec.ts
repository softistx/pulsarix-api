import { describe, expect, test } from "bun:test";
import { readableText } from "./comments.rules";

const md = (body: string) => readableText({ body, format: "markdown" });
const ID = "019a0000-0000-7000-8000-000000000001";

describe("readable text of a plain comment", () => {
  test("only the mention markers are reduced, with no format or plain", () => {
    const body = `**a** @[Ada](${ID}) - [x](http://a.test)`;
    const read = "**a** @Ada - [x](http://a.test)";
    expect(readableText({ body })).toBe(read);
    expect(readableText({ body, format: "plain" })).toBe(read);
  });
});

describe("readable text of a markdown comment", () => {
  test("headings, paragraphs and emphasis lose their marks", () => {
    expect(md("## Title\n\nSome **bold**, _soft_ and ~~gone~~.\nSame.")).toBe(
      "Title\n\nSome bold, soft and gone.\nSame.",
    );
  });

  test("bullets, numbers from their start, nesting and tasks", () => {
    expect(md("* a\n* b\n  * c\n    * d\n\nthen\n\n3. e\n4. f")).toBe(
      "- a\n- b\n  - c\n    - d\n\nthen\n\n3. e\n4. f",
    );
    expect(md("- [x] done\n- [ ] todo")).toBe("- [x] done\n- [ ] todo");
    expect(md("- a\n\n- b")).toBe("- a\n- b");
  });

  test("code and quotes keep their text only", () => {
    expect(md("```js\nconst a = **1**;\n```\n\nrun `bun` now")).toBe(
      "const a = **1**;\n\nrun bun now",
    );
    expect(md("> quoted\n> still\n\nafter")).toBe("quoted\nstill\n\nafter");
    expect(md("- item\n  ```\n  code\n  ```")).toBe("- item\ncode");
  });

  test("a web or mail link shows its address, any other one its text", () => {
    expect(
      md("[doc](https://a.test/x) [mail](mailto:a@b.test) <https://c.test>"),
    ).toBe("doc (https://a.test/x) mail (mailto:a@b.test) https://c.test");
    expect(md(`[here](/issues/${ID}) [bad](javascript:alert)`)).toBe(
      "here bad",
    );
    expect(md("![shot](https://a.test/s.png) ![local](s.png)")).toBe(
      "shot (https://a.test/s.png) local",
    );
  });

  test("a table is one line per row", () => {
    expect(md("| a | b |\n|---|---|\n| 1 | **2** |\n| 3 |  |")).toBe(
      "a | b\n1 | 2\n3 |",
    );
  });

  test("raw HTML stays as it was typed, blank lines collapse", () => {
    expect(md("a <b>x</b>\n\n<div>\n*y*\n</div>\n\n\n\n---\n\nz")).toBe(
      "a <b>x</b>\n\n<div>\n*y*\n</div>\n\nz",
    );
  });

  test("a mention keeps its whole label and never its id", () => {
    const body = `@[Ada_L*](${ID}) @[_bo_](${ID}) **@[a*b*c](${ID})**`;
    expect(md(body)).toBe("@Ada_L* @_bo_ @a*b*c");
    expect(md(`\`@[Ada](${ID})\`\n\n\`\`\`\n@[Bo](${ID})\n\`\`\``)).toBe(
      "@Ada\n\n@Bo",
    );
    expect(md(`[see @[Ada](${ID})](https://a.test)`)).toBe(
      "see @Ada (https://a.test)",
    );
  });

  test("markdown that shows nothing stays as typed", () => {
    expect(md("---")).toBe("---");
  });
});

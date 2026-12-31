import { describe, expect, test } from "bun:test";
import type { FormBlock, FormGroup } from "../models";
import { blockSetIssues, blocksOf, keptOrder, orderOf } from "./blocks.rules";

const ID = /^[A-Za-z0-9_-]{1,50}$/;

const block = (id: string, more: Partial<FormBlock> = {}): FormBlock => ({
  id,
  kind: "text",
  tone: null,
  texts: [],
  condition: null,
  ...more,
});

const group = (more: Partial<FormGroup> = {}): FormGroup => ({
  id: "g",
  title: [],
  help: [],
  condition: null,
  columns: null,
  mixedWidths: false,
  fields: [],
  ...more,
});

const found = (...groups: FormGroup[]) =>
  blockSetIssues(groups, ID).map(({ path, code }) => [path, code]);

describe("what a stored group without blocks reads as", () => {
  test("no block, and its questions in order", () => {
    const stored = group({ fields: [{ id: "a" }, { id: "b" }] as never });
    expect(blocksOf(stored)).toEqual([]);
    expect(orderOf(stored)).toEqual(["a", "b"]);
    expect(found(stored)).toEqual([]);
  });
});

describe("keptOrder", () => {
  const stored = ["top", "a", "mid", "b", "end"];
  const blocks = ["top", "mid", "end"];

  test("leaves an untouched group as it was", () => {
    expect(keptOrder(stored, ["a", "b"], blocks)).toEqual(stored);
  });

  test("an added question takes its place among the questions", () => {
    expect(keptOrder(stored, ["a", "new", "b", "last"], blocks)).toEqual([
      "top",
      "a",
      "new",
      "mid",
      "b",
      "last",
      "end",
    ]);
  });

  test("a block of a removed question stays above the next one left", () => {
    expect(keptOrder(stored, ["a"], blocks)).toEqual([
      "top",
      "a",
      "mid",
      "end",
    ]);
    expect(keptOrder(stored, ["b"], blocks)).toEqual([
      "top",
      "mid",
      "b",
      "end",
    ]);
    expect(keptOrder(stored, [], blocks)).toEqual(blocks);
  });

  test("a moved question takes the block above it along", () => {
    expect(keptOrder(stored, ["b", "a"], blocks)).toEqual([
      "mid",
      "b",
      "top",
      "a",
      "end",
    ]);
  });

  test("a block the stored order does not name goes last", () => {
    expect(keptOrder(["a"], ["a"], ["new"])).toEqual(["a", "new"]);
    expect(keptOrder([], ["a"], [])).toEqual(["a"]);
  });
});

describe("blockSetIssues", () => {
  const one = (more: Partial<FormBlock>) =>
    found(group({ blocks: [block("x", more)], order: ["x"] }));

  test("accepts each kind", () => {
    const callout = block("c", { kind: "callout", tone: "warning" });
    const rule = block("s", { kind: "separator" });
    const blocks = [block("t"), callout, rule];
    expect(found(group({ blocks, order: ["s", "t", "c"] }))).toEqual([]);
  });

  test("refuses a bad id, a tone off a callout, a separator's text", () => {
    expect(found(group({ blocks: [block("a b")], order: ["a b"] }))).toEqual([
      ["blocks.a b.id", "validation.errors.invalid"],
    ]);
    expect(one({ tone: "info" })).toEqual([
      ["blocks.x.tone", "validation.errors.invalid"],
    ]);
    const texts = [{ language: "en", label: "No" }];
    expect(one({ kind: "separator", texts })).toEqual([
      ["blocks.x.texts", "validation.errors.invalid"],
    ]);
  });

  test("takes 2000 characters a text, and no more", () => {
    const texts = (length: number) => [
      { language: "en", label: "a".repeat(length) },
    ];
    expect(one({ texts: texts(2000) })).toEqual([]);
    expect(one({ texts: texts(2001) })).toEqual([
      ["blocks.x.texts", "validation.errors.too-long"],
    ]);
  });

  test("refuses an id held by a block, a question or a group", () => {
    const first = group({
      fields: [{ id: "q" }] as never,
      blocks: [block("q"), block("h"), block("d")],
      order: ["q", "h", "d"],
    });
    const second = group({ id: "h", blocks: [block("d")], order: ["d"] });
    const duplicates = found(first, second).filter(
      ([, code]) => code === "forms.errors.duplicate",
    );
    expect(duplicates.map(([path]) => path)).toEqual([
      "blocks.q.id",
      "blocks.h.id",
      "blocks.d.id",
    ]);
  });

  test("the order lists each question and block once, as fields does", () => {
    const fields = [{ id: "a" }, { id: "b" }] as never;
    const listed = (order: string[]) =>
      found(group({ fields, blocks: [block("x")], order })).map(
        ([path]) => path,
      );
    expect(listed(["a", "x", "b"])).toEqual([]);
    for (const order of [
      ["a", "b"],
      ["a", "x", "x", "b"],
      ["b", "x", "a"],
      ["a", "x", "b", "z"],
      ["a", "x", "z"],
    ]) {
      expect(listed(order)).toEqual(["groups.g.order"]);
    }
  });
});

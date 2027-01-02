import { describe, expect, test } from "bun:test";
import {
  csvCell,
  csvFileName,
  csvText,
  decimalHours,
  inGroupOrder,
  labelNames,
} from "./time-tracking.utils";

describe("CSV", () => {
  test("quotes every field and doubles its quotes", () => {
    expect(csvCell("plain")).toBe('"plain"');
    expect(csvCell('a "b", c\r\nd')).toBe('"a ""b"", c\r\nd"');
  });

  test("keeps a formula as text", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
      expect(csvCell(`${start}1+1`)).toBe(`"'${start}1+1"`);
    }
    expect(csvCell("a=b")).toBe('"a=b"');
  });

  test("starts with a byte order mark and ends each row with CRLF", () => {
    expect(csvText([["a", "é"], ["b"]])).toBe('\uFEFF"a","é"\r\n"b"\r\n');
  });

  test("hours are decimal, and the file is named for its days", () => {
    expect(decimalHours(5400)).toBe("1.50");
    expect(decimalHours(60)).toBe("0.02");
    expect(csvFileName("temps", "2026-12-01", null)).toBe(
      "temps-2026-12-01.csv",
    );
    expect(csvFileName("time", null, undefined)).toBe("time.csv");
  });
});

describe("labelNames", () => {
  const labels = [
    { id: "a", name: "Billing" },
    { id: "b", name: "Design" },
    { id: "c", name: "urgent" },
  ];
  const id = (hex: string) => ({ toHexString: () => hex });

  test("joins the names a ticket holds, in the order of the labels", () => {
    expect(labelNames(labels, [id("c"), id("a")])).toBe("Billing, urgent");
  });

  test("is empty with no label, or one that no longer exists", () => {
    expect(labelNames(labels, [])).toBe("");
    expect(labelNames(labels, [id("z")])).toBe("");
  });
});

describe("inGroupOrder", () => {
  test("follows the groups, keeps the order within one, unknown keys last", () => {
    const items = ["b1", "x1", "a1", "b2", "a2"];
    const sorted = inGroupOrder(items, ["a", "b"], (item) => item.charAt(0));
    expect(sorted).toEqual(["a1", "a2", "b1", "b2", "x1"]);
  });
});

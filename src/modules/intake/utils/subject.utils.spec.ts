import { describe, expect, test } from "bun:test";
import { subjectName } from "./subject.utils";

describe("subjectName", () => {
  test("an ordinary name comes through unchanged", () => {
    for (const name of [
      "Pulsarix",
      "Équipe Été — Réservations (v2.5)",
      "St. Mary's J.R.R. 3.0",
      "Поддержка: общая",
    ]) {
      expect(subjectName(name)).toBe(name);
    }
  });

  test("line breaks, control and direction characters go, whitespace collapses", () => {
    expect(subjectName("  Alpha\r\nBcc:\tx\u0000\u2028y\u202Ez   end ")).toBe(
      "Alpha Bcc: x yz end",
    );
  });

  test("a URL, a domain, an address and an IP are no link any more", () => {
    expect(subjectName("Win https://evil.example/x")).toBe(
      "Win https[:]//evil[.]example/x",
    );
    expect(subjectName("www.evil.com")).toBe("www[.]evil[.]com");
    expect(subjectName("a@evil。com")).toBe("a@evil[.]com");
    expect(subjectName("10.0.0.1/login")).toBe("10[.]0[.]0[.]1/login");
  });

  test("a long name is cut to 60 characters with an ellipsis", () => {
    expect(subjectName("é".repeat(60))).toBe("é".repeat(60));
    expect(subjectName("é".repeat(80))).toBe(`${"é".repeat(59)}…`);
  });
});

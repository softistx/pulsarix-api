import { describe, expect, test } from "bun:test";
import { decimalAmount, statementOf } from "./statement.utils";

describe("a statement", () => {
  test("writes amounts with the currency's decimals", () => {
    expect(decimalAmount(12345, "EUR")).toBe("123.45");
    expect(decimalAmount(12345, "XAF")).toBe("12345");
  });

  test("lists the lines, the time with no rate, then the totals", () => {
    const line = {
      projectKey: "WEB",
      issueKey: "WEB-1",
      title: "=cmd",
      seconds: 1200,
    };
    const { fileName, content } = statementOf(
      {
        from: "2026-12-01",
        to: "2026-12-31",
        currency: "EUR",
        lines: [{ ...line, billedSeconds: 1800, rate: 6000, amount: 3000 }],
        unpriced: [{ ...line, issueKey: "WEB-2", title: "Free" }],
        seconds: 1200,
        billedSeconds: 1800,
        amount: 3000,
      },
      (key) => key,
    );
    expect(fileName).toBe("file-2026-12-01-2026-12-31.csv");
    expect(content.split("\r\n")).toEqual([
      '﻿"project","ticket","title","hours","billed-hours","rate","amount","currency"',
      `"WEB","WEB-1","'=cmd","0.33","0.50","60.00","30.00","EUR"`,
      '"WEB","WEB-2","Free","0.33","","","","EUR"',
      '"total","","","0.33","0.50","","30.00","EUR"',
      "",
    ]);
  });
});

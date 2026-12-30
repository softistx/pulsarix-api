import { describe, expect, test } from "bun:test";
import { recheckGate } from "./recheck";

const gateAt = (maxEntries?: number) => {
  const clock = { at: 1_000 };
  const gate = recheckGate({
    delayMs: 100,
    now: () => clock.at,
    ...(maxEntries && { maxEntries }),
  });
  return { clock, gate };
};

describe("recheckGate", () => {
  test("a key is due once per delay, each key on its own", () => {
    const { clock, gate } = gateAt();
    expect(gate.due("a")).toBe(true);
    expect(gate.due("a")).toBe(false);
    expect(gate.due("b")).toBe(true);
    clock.at += 99;
    expect(gate.due("a")).toBe(false);
    clock.at += 1;
    expect(gate.due("a")).toBe(true);
  });

  test("expired entries are dropped", () => {
    const { clock, gate } = gateAt();
    gate.due("a");
    gate.due("b");
    clock.at += 100;
    gate.due("c");
    expect(gate.size).toBe(1);
  });

  test("the oldest entry goes beyond the cap", () => {
    const { gate } = gateAt(2);
    gate.due("a");
    gate.due("b");
    gate.due("c");
    expect(gate.size).toBe(2);
    expect(gate.due("b")).toBe(false);
    expect(gate.due("a")).toBe(true);
  });
});

import { describe, expect, test } from "bun:test";
import {
  endOf,
  isOpen,
  reminderThreshold,
  sendingsMatch,
  shapedMessage,
  shapedSigner,
  signerIssues,
  stateAt,
  stateFilter,
} from "./sendings.rules";

const now = new Date("2026-03-01T00:00:00.000Z");
const later = new Date("2026-03-02T00:00:00.000Z");
const signer = { name: " Alex ", email: " Alex@Example.com " };

describe("sendings rules", () => {
  test("a sending ends 30 days after it is sent, reminded 3 days before", () => {
    expect(endOf(now).toISOString()).toBe("2026-03-31T00:00:00.000Z");
    expect(reminderThreshold(now).toISOString()).toBe(
      "2026-03-04T00:00:00.000Z",
    );
  });

  test("past its end a live sending is expired, a settled one stays", () => {
    expect(stateAt({ state: "opened", expiresAt: now }, now)).toBe("expired");
    expect(stateAt({ state: "opened", expiresAt: later }, now)).toBe("opened");
    expect(stateAt({ state: "signed", expiresAt: now }, later)).toBe("signed");
    expect(isOpen({ state: "sent", expiresAt: later }, now)).toBe(true);
    expect(isOpen({ state: "declined", expiresAt: later }, now)).toBe(false);
  });

  test("filters by the state a reader sees", () => {
    expect(stateFilter("sent", now)).toEqual({
      state: "sent",
      expiresAt: { $gt: now },
    });
    expect(stateFilter("expired", now)).toHaveProperty("$or");
    expect(stateFilter("declined", now)).toEqual({ state: "declined" });
  });

  test("accepts exactly one signer with a name and an address", () => {
    expect(signerIssues([signer])).toEqual([]);
    expect(signerIssues([]).map((i) => i.path)).toEqual(["signers"]);
    expect(signerIssues([signer, signer]).map((i) => i.path)).toEqual([
      "signers",
    ]);
    expect(
      signerIssues([{ name: " ", email: "no" }]).map((i) => i.path),
    ).toEqual(["signers.0.name", "signers.0.email"]);
  });

  test("stores the signer trimmed, the address in lower case", () => {
    expect(shapedSigner(signer, "fr")).toEqual({
      name: "Alex",
      email: "alex@example.com",
      language: "fr",
    });
  });
});

describe("shapedMessage", () => {
  test("trims the text, and blank is none", () => {
    expect(shapedMessage(" a\r\nb \n")).toBe("a\nb");
    for (const message of ["  \n ", "", null, undefined]) {
      expect(shapedMessage(message)).toBeNull();
    }
  });
});

describe("sendingsMatch", () => {
  test("keeps the state's alternatives beside the searched words", () => {
    const match = sendingsMatch(
      { state: "expired", search: "ada" },
      new Date("2026-03-01"),
    );
    expect(Object.keys(match).sort()).toEqual(["$and", "$or"]);
    expect(sendingsMatch({ search: "  " }, new Date())).toEqual({});
  });
});

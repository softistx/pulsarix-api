import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { WidgetKeyDocument } from "../models";
import { PENDING_SLOT_MINUTES } from "../rules/uploads.rules";
import { decoyTickets, ticketExpiry, ticketFor } from "./slot-tickets.utils";
import { readTicket } from "./tickets.utils";

const SECRET = "s".repeat(40);
const key = {
  _id: new ObjectId(),
  organisationId: new ObjectId(),
} as WidgetKeyDocument;
const file = {
  role: "screenshot",
  name: "shot.png",
  type: "image/png",
  size: 10,
} as const;
const now = new Date("2026-01-01T00:00:00Z");
const REPORT = "c".repeat(24);
const SLOT = "d".repeat(24);

describe("the upload tickets", () => {
  test("expire with the pending slot", () => {
    expect(ticketExpiry(now).getTime() - now.getTime()).toBe(
      PENDING_SLOT_MINUTES * 60_000,
    );
  });
  test("are signed for one slot of one report", () => {
    const made = ticketFor(SECRET, key, REPORT, SLOT, file, false, now);
    expect(readTicket(SECRET, made.ticket)).toMatchObject({
      reportId: REPORT,
      slot: SLOT,
      decoy: false,
    });
  });
  test("decoys name new slots and say so", () => {
    const [decoy] = decoyTickets(SECRET, key, REPORT, [file], now);
    expect(readTicket(SECRET, decoy?.ticket ?? "")).toMatchObject({
      decoy: true,
    });
  });
});

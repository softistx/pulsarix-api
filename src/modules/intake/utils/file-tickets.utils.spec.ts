import { describe, expect, test } from "bun:test";
import {
  DOWNLOAD_MINUTES,
  downloadLink,
  readDownload,
  signDownload,
} from "./file-tickets.utils";
import { signTicket } from "./tickets.utils";

const SECRET = "s".repeat(40);
const NOW = 1_800_000_000_000;
const given = {
  organisationId: "a".repeat(24),
  key: "11111111-2222-3333-4444-555555555555",
  size: "full" as const,
};
const claims = { ...given, expiresAt: NOW + 60_000 };
const part = (ticket: string, index: number) =>
  ticket.split(".")[index] as string;
const payloadOf = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

describe("signDownload and readDownload", () => {
  test("a link reads back as the claims it was signed with", () => {
    const ticket = signDownload(SECRET, claims);
    expect(ticket.split(".")).toHaveLength(2);
    expect(readDownload(SECRET, ticket, NOW)).toEqual(claims);
  });

  test("a deadline in the past, or reached, refuses", () => {
    const ticket = signDownload(SECRET, claims);
    expect(readDownload(SECRET, ticket, claims.expiresAt - 1)).not.toBeNull();
    expect(readDownload(SECRET, ticket, claims.expiresAt)).toBeNull();
    expect(readDownload(SECRET, ticket, claims.expiresAt + 1)).toBeNull();
  });

  test("a tampered payload, a swapped size or organisation, another secret refuse", () => {
    const ticket = signDownload(SECRET, claims);
    for (const changed of [
      { ...claims, size: "256" },
      { ...claims, organisationId: "b".repeat(24) },
      { ...claims, key: "11111111-2222-3333-4444-666666666666" },
      { ...claims, expiresAt: claims.expiresAt + 3_600_000 },
    ]) {
      const forged = `${payloadOf({ purpose: "report-file-read", ...changed })}.${part(ticket, 1)}`;
      expect(readDownload(SECRET, forged, NOW)).toBeNull();
    }
    expect(readDownload("o".repeat(40), ticket, NOW)).toBeNull();
    expect(readDownload(SECRET, `${part(ticket, 0)}.x`, NOW)).toBeNull();
    expect(readDownload(SECRET, "", NOW)).toBeNull();
    expect(readDownload(SECRET, `${ticket}.more`, NOW)).toBeNull();
    expect(readDownload(SECRET, "a".repeat(1_001), NOW)).toBeNull();
  });

  test("an upload ticket is never a download link, nor the reverse", () => {
    const upload = signTicket(SECRET, {
      organisationId: given.organisationId,
      keyId: "b".repeat(24),
      reportId: "c".repeat(24),
      slot: "d".repeat(24),
      type: "image/png",
      size: 10,
      expiresAt: claims.expiresAt,
      decoy: false,
    });
    expect(readDownload(SECRET, upload, NOW)).toBeNull();
    // Even re-signed with the download key family's claims shape.
    expect(
      readDownload(
        SECRET,
        `${payloadOf({ ...claims })}.${part(signDownload(SECRET, claims), 1)}`,
        NOW,
      ),
    ).toBeNull();
  });
});

describe("downloadLink", () => {
  test("is absolute on the given origin, valid for 10 minutes", () => {
    const link = downloadLink("https://api.example.test/", SECRET, given, NOW);
    expect(
      link.startsWith("https://api.example.test/public/report-files/"),
    ).toBe(true);
    const ticket = link.slice(link.lastIndexOf("/") + 1);
    expect(readDownload(SECRET, ticket, NOW)).toEqual({
      ...given,
      expiresAt: NOW + DOWNLOAD_MINUTES * 60_000,
    });
    expect(
      readDownload(SECRET, ticket, NOW + DOWNLOAD_MINUTES * 60_000),
    ).toBeNull();
  });
});

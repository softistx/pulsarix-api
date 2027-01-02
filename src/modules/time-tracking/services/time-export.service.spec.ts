import { describe, expect, test } from "bun:test";
import { dbOf } from "@softistx/alxia-tenancy";
import { ObjectId } from "mongodb";
import { codeOf } from "~/http";
import { CreateLabel } from "~/projects";
import { tracked } from "~/time-entries";
import { Csv, type CsvData } from "~/time-reports";
import { tenancy } from "../../../config/db";

const lines = (content: string) => content.slice(1, -2).split("\r\n");

describe("the CSV export", () => {
  test("words its headers in the request's language and keeps formulas as text", async () => {
    const { asOwner, organisation, kit, owner, issue, log } = await tracked();
    await log(asOwner, issue.id, {
      date: "2026-01-02",
      durationSeconds: 5400,
      note: '=HYPERLINK("x")',
    });
    const french = kit.client(owner.token, {
      organisation: organisation.id,
      language: "fr",
    });
    const { timeCsv } = await french.call<CsvData>(Csv, {
      filter: { from: "2026-01-01" },
    });
    expect(timeCsv).toMatchObject({
      fileName: "temps-2026-01-01.csv",
      rowCount: 1,
      truncated: false,
    });
    expect(timeCsv.content.startsWith("﻿")).toBe(true);
    const [header, row] = lines(timeCsv.content);
    expect(header).toBe(
      '"Date","Projet","Ticket","Titre","Étiquettes","Personne","Heures","Note","Origine"',
    );
    expect(row).toStartWith('"2026-01-02","ABC","ABC-1","An issue","",');
    expect(row).toEndWith(`,"1.50","'=HYPERLINK(""x"")","Saisie"`);
    expect(row).not.toContain("@");
  });

  test("names each ticket's labels, by name, in one column", async () => {
    const { asOwner, projectId, make, log } = await tracked();
    const label = async (name: string) =>
      (
        await asOwner.call<{ createLabel: { id: string } }>(CreateLabel, {
          input: { projectId, name, colour: "#ff0000" },
        })
      ).createLabel.id;
    const labelIds = [await label("urgent"), await label("Billing")];
    await log(asOwner, await make({ labelIds }), { date: "2026-01-03" });
    await log(asOwner, await make(), { date: "2026-01-02" });
    const { timeCsv } = await asOwner.call<CsvData>(Csv);
    const [, labelled, bare] = lines(timeCsv.content);
    expect(labelled).toContain('"Work","Billing, urgent",');
    expect(bare).toContain('"Work","",');
  });

  test("holds 5000 rows at most and says when it cut", async () => {
    const { asOwner, organisation, issue, log } = await tracked();
    await log(asOwner, issue.id, { date: "2026-01-02" });
    const db = dbOf(await tenancy.databaseOf(organisation.id));
    const entries = db.collection("timeEntries");
    const written = await entries.findOne({});
    await entries.insertMany(
      Array.from({ length: 5000 }, () => ({
        ...written,
        _id: new ObjectId(),
        date: "2025-01-01",
      })),
    );
    const { timeCsv } = await asOwner.call<CsvData>(Csv);
    expect(timeCsv).toMatchObject({ rowCount: 5000, truncated: true });
    const rows = lines(timeCsv.content);
    expect(rows).toHaveLength(5001);
    expect(rows[1]).toStartWith('"2026-01-02"');
  });

  test("groupBy only orders the lines, as the summary does", async () => {
    const { asOwner, asMember, issue, log } = await tracked();
    await log(asOwner, issue.id, { date: "2026-01-03", note: "c" });
    await log(asMember, issue.id, { date: "2026-01-02", note: "b" });
    await log(asMember, issue.id, { date: "2026-01-01", note: "a" });
    const plain = (await asOwner.call<CsvData>(Csv)).timeCsv;
    const grouped = (await asOwner.call<CsvData>(Csv, { groupBy: "person" }))
      .timeCsv;
    const notes = (content: string) =>
      lines(content)
        .slice(1)
        .filter(Boolean)
        .map((row) => row.split(",").at(-2)?.replaceAll('"', ""));
    expect(notes(plain.content)).toEqual(["c", "b", "a"]);
    // The member logged the most: their lines come first, newest first.
    expect(notes(grouped.content)).toEqual(["b", "a", "c"]);
    expect(lines(grouped.content).toSorted()).toEqual(
      lines(plain.content).toSorted(),
    );
    expect(grouped.fileName).toBe(plain.fileName);
    const own = await asMember.call<CsvData>(Csv, { groupBy: "project" });
    expect(notes(own.timeCsv.content)).toEqual(["b", "a"]);
  });

  test("a member exports their own entries only", async () => {
    const { asMember, admin, asAdmin, issue, log } = await tracked();
    await log(asAdmin, issue.id);
    const { timeCsv } = await asMember.call<CsvData>(Csv);
    expect(timeCsv.rowCount).toBe(0);
    const refused = await asMember.attempt(Csv, {
      filter: { accountIds: [admin.id] },
    });
    expect(codeOf(refused)).toBe("auth.errors.forbidden");
  });
});

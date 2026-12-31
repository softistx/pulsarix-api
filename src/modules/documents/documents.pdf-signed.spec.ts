import { describe, expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { plainPdf } from "~/documents";
import { png } from "~/media";
import {
  drawable,
  TextDoesNotFit,
  writeFillable,
  writeSigned,
} from "./documents.pdf";
import type { DocumentField } from "./models";

const field = (
  id: string,
  kind: DocumentField["kind"],
  y: number,
  extra: Partial<DocumentField> = {},
): DocumentField => ({
  id,
  kind,
  label: id,
  page: 0,
  x: 0.1,
  y,
  width: 0.8,
  height: 0.07,
  required: false,
  options: [],
  ...extra,
});

const fields = [
  field("name", "text", 0.05),
  field("notes", "long_text", 0.15, { height: 0.2 }),
  field("when", "date", 0.4),
  field("agree", "checkbox", 0.5, { width: 0.1 }),
  field("plan", "choice", 0.6, { options: ["Essentiel", "Étendu"] }),
  field("sign", "signature", 0.75, { height: 0.15 }),
];

const values = new Map([
  ["name", "Zoé Lefèvre-Ōkami"],
  ["notes", "Première ligne\nDeuxième ligne, à côté"],
  ["when", "2026-03-09"],
  ["agree", "true"],
  ["plan", "Étendu"],
]);

async function signed(rotate: 0 | 90, over: Map<string, string> = values) {
  const fillable = await writeFillable(
    await plainPdf([{ rotate, size: [400, 600] }]),
    fields,
  );
  let told = "";
  const written = await writeSigned({
    fillable,
    fields,
    values: over,
    signature: png(300, 100),
    evidence: (filledSha256) => {
      told = filledSha256;
      return {
        title: "Evidence",
        subtitle: "simple electronic signature",
        rows: [["SHA-256", filledSha256]],
        footnote: "end",
      };
    },
  });
  return { ...written, told };
}

async function pagesOf(bytes: Uint8Array) {
  const document = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const pages = [];
  for (let no = 1; no <= document.numPages; no += 1) {
    const page = await document.getPage(no);
    const { items } = await page.getTextContent();
    const { fnArray } = await page.getOperatorList();
    pages.push({
      text: items.map((i) => ("str" in i ? i.str : "")).join(""),
      pictures: fnArray.filter((op) => op === OPS.paintImageXObject).length,
      annotations: (await page.getAnnotations()).length,
    });
  }
  return pages;
}

const sha256 = (bytes: Uint8Array) =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

describe("writeSigned", () => {
  for (const rotate of [0, 90] as const) {
    test(`flattens every field and adds the evidence page (${rotate})`, async () => {
      const file = await signed(rotate);
      expect(file.sha256).toBe(sha256(file.bytes));
      expect(file.filledSha256).toBe(file.told);
      expect(file.filledSha256).not.toBe(file.sha256);
      const form = (await PDFDocument.load(file.bytes)).getForm();
      expect(form.getFields()).toEqual([]);
      const [first, evidence, ...more] = await pagesOf(file.bytes);
      expect(more).toEqual([]);
      for (const text of [
        "Zoé Lefèvre-Ōkami",
        "Deuxième ligne, à côté",
        "09/03/2026",
        "Étendu",
      ]) {
        expect(first?.text).toContain(text);
      }
      expect(first?.pictures).toBe(1);
      expect(first?.annotations).toBe(0);
      expect(evidence?.text).toContain("simple electronic signature");
      expect(evidence?.text).toContain(file.filledSha256.slice(0, 20));
    });
  }

  test("refuses a text its box cannot show", async () => {
    const long = new Map([["name", "W".repeat(200)]]);
    const refused = await signed(0, long).catch((error) => error);
    expect(refused).toBeInstanceOf(TextDoesNotFit);
    expect((refused as TextDoesNotFit).fieldIds).toEqual(["name"]);
  });

  test("draws Latin, Greek and Cyrillic, not every script", async () => {
    const draws = await drawable();
    expect(draws("Zoé Ōkami Ω Жук\n")).toBe(true);
    for (const text of ["漢字", "مرحبا", "ok 🙂"]) {
      expect(draws(text)).toBe(false);
    }
  });
});

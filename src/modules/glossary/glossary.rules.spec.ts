import { describe, expect, test } from "bun:test";
import { relevantEntries, shapedTerm, termKey } from "./glossary.rules";

const shipped = (language: string) => ["en", "fr", "es"].includes(language);

const row = (
  term: string,
  sourceLanguage: string,
  translations: { language: string; label: string }[] = [],
) => ({
  term,
  termKey: termKey(term),
  sourceLanguage,
  keepAsIs: translations.length === 0,
  translations,
});

describe("the glossary's rules", () => {
  test("keeps a language left out and drops a null one", () => {
    const current = row("Ticket", "en", [
      { language: "fr", label: "Billet" },
      { language: "es", label: "Boleto" },
    ]);
    const { row: next, issues } = shapedTerm(
      current,
      { translations: [{ language: "es", label: null }] },
      shipped,
    );
    expect(issues).toEqual([]);
    expect(next.translations).toEqual([{ language: "fr", label: "Billet" }]);
  });

  test("lets a retired language stay and be dropped", () => {
    const current = row("Ticket", "en", [
      { language: "de", label: "Fahrkarte" },
      { language: "fr", label: "Billet" },
    ]);
    for (const translations of [[], [{ language: "de", label: null }]]) {
      expect(shapedTerm(current, { translations }, shipped).issues).toEqual([]);
    }
  });

  test("gives a call only the terms of its pair that its texts hold", () => {
    const terms = [
      row("Élan", "en"),
      row("Ticket", "en", [{ language: "fr", label: "Billet" }]),
      row("Board", "en", [{ language: "es", label: "Tablero" }]),
      row("Sprint", "fr"),
      row("Invoice", "en"),
    ];
    const texts = ["The ELAN ticket", "board and sprint"];
    expect(relevantEntries(terms, { from: "en", to: "fr", texts })).toEqual([
      { term: "Élan", translation: null },
      { term: "Ticket", translation: "Billet" },
    ]);
  });
});

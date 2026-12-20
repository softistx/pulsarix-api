import { describe, expect, test } from "bun:test";
import { answerWith } from "./mcp.report-file";

const webp = { bytes: new Uint8Array([1, 2, 3]), type: "image/webp" };
const png = (name = "shot.png") => ({
  fileName: name,
  mime: "image/png",
  previewKey: "256",
});
const link = (rendition: string) =>
  `https://api.test/public/report-files/${rendition}`;

type Part = { type: string; text?: string };
const parts = (result: unknown) => (result as { content?: Part[] }).content;

describe("report_file answer", () => {
  test("the preview is the default picture", async () => {
    const asked: string[] = [];
    const result = await answerWith({
      file: png(),
      wanted: "preview",
      picture: async (rendition) => {
        asked.push(rendition);
        return webp;
      },
      link,
    });
    expect(asked).toEqual(["preview"]);
    expect(typeof result).toBe("object");
    expect(JSON.stringify(result)).toContain("image/webp");
    expect(JSON.stringify(result)).toContain("preview (256 px)");
    expect(parts(result)).toBeUndefined();
  });

  test("full size is asked first when wanted", async () => {
    const asked: string[] = [];
    await answerWith({
      file: png(),
      wanted: "full",
      picture: async (rendition) => {
        asked.push(rendition);
        return rendition === "full" ? webp : null;
      },
      link,
    });
    expect(asked).toEqual(["full"]);
  });

  test("a full picture over the cap falls back to its thumbnail", async () => {
    const asked: string[] = [];
    const result = await answerWith({
      file: png(),
      wanted: "full",
      picture: async (rendition) => {
        asked.push(rendition);
        return rendition === "preview" ? webp : null;
      },
      link,
    });
    expect(asked).toEqual(["full", "preview"]);
    expect(JSON.stringify(result)).toContain("preview (256 px)");
  });

  test("a picture with no thumbnail is read in full", async () => {
    const asked: string[] = [];
    await answerWith({
      file: { ...png(), previewKey: null },
      wanted: "preview",
      picture: async (rendition) => {
        asked.push(rendition);
        return webp;
      },
      link,
    });
    expect(asked).toEqual(["full"]);
  });

  test("a PDF with no inline picture answers its link", async () => {
    const result = await answerWith({
      file: { fileName: "spec.pdf", mime: "application/pdf", previewKey: null },
      wanted: "preview",
      picture: async () => null,
      link,
    });
    expect(result).toBe(
      "spec.pdf (application/pdf): no inline picture; download it from https://api.test/public/report-files/full (valid 10 minutes, share it with nobody)",
    );
  });

  test("an oversized picture answers the link of the wanted rendition", async () => {
    const result = await answerWith({
      file: png("big.png"),
      wanted: "full",
      picture: async () => null,
      link,
    });
    expect(String(result)).toContain("big.png");
    expect(String(result)).toContain("/full");
  });
});

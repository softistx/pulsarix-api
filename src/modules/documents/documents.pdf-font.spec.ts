import { describe, expect, test } from "bun:test";
import { drawable, faceDrawing, pointsOf } from "./documents.pdf-font";

describe("the module's font", () => {
  test("writes in the regular face what a run's own face lacks", async () => {
    const held = await pointsOf("italic");
    expect(faceDrawing("Été", "italic", held)).toBe("italic");
    // The som sign: the regular face draws it, the italic ones do not.
    expect(faceDrawing("5 \u20c0", "italic", held)).toBe("regular");
    expect((await pointsOf("regular")).has(0x20c0)).toBe(true);
  });

  test("says what it cannot draw", async () => {
    const can = await drawable();
    expect(can("Été\nОк")).toBe(true);
    expect(can("名")).toBe(false);
  });
});

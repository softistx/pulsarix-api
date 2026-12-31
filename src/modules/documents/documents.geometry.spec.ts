import { describe, expect, test } from "bun:test";
import {
  pdfRect,
  quarterTurn,
  shownBox,
  widgetPlacement,
} from "./documents.geometry";

// A 200 x 400 box offset from the origin, and a field near the top left of
// what the reader sees: 10 % in, 20 % down, 30 % wide, 5 % high.
const box = { x: 10, y: 20, width: 200, height: 400 };
const area = { x: 0.1, y: 0.2, width: 0.3, height: 0.05 };

const near = (actual: object, expected: Record<string, number>) => {
  for (const [key, value] of Object.entries(expected)) {
    expect((actual as Record<string, number>)[key]).toBeCloseTo(value, 6);
  }
};

describe("a field's rectangle in PDF space", () => {
  test("upright page", () => {
    near(pdfRect(box, 0, area), { x: 30, y: 320, width: 60, height: 20 });
  });

  test("page turned a quarter clockwise", () => {
    near(pdfRect(box, 90, area), { x: 50, y: 60, width: 10, height: 120 });
  });

  test("page turned half way", () => {
    near(pdfRect(box, 180, area), { x: 130, y: 100, width: 60, height: 20 });
  });

  test("page turned three quarters", () => {
    near(pdfRect(box, 270, area), { x: 160, y: 260, width: 10, height: 120 });
  });

  test("the widget keeps the field's size as displayed", () => {
    const rect = { x: 50, y: 60, width: 10, height: 120 };
    near(widgetPlacement(rect, 90), { x: 60, width: 120, height: 10 });
    near(widgetPlacement(rect, 180), { x: 60, y: 180, width: 10 });
    near(widgetPlacement(rect, 270), { y: 180, width: 120, height: 10 });
    near(widgetPlacement(rect, 0), rect);
  });
});

test("any angle is a quarter turn", () => {
  expect([0, 90, 450, -90, 720].map(quarterTurn)).toEqual([0, 90, 90, 270, 0]);
});

test("the crop box is kept within the media box", () => {
  const media = { x: 0, y: 0, width: 100, height: 100 };
  near(shownBox(media, { x: 10, y: 20, width: 200, height: 30 }), {
    x: 10,
    y: 20,
    width: 90,
    height: 30,
  });
  expect(shownBox(media, { x: 300, y: 300, width: 10, height: 10 })).toBe(
    media,
  );
});

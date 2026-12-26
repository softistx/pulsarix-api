import { expect, test } from "bun:test";
import type { WidgetKeyDocument } from "../models";
import { formPublicLinkOf } from "./public-link.utils";

test("a link shows its key, its switch and its dates only", () => {
  const createdAt = new Date();
  const link = {
    publicKey: "fl_live_x",
    active: false,
    createdAt,
    label: "public link",
  } as unknown as WidgetKeyDocument;
  expect(formPublicLinkOf(link)).toEqual({
    key: "fl_live_x",
    active: false,
    createdAt,
    lastUsedAt: null,
  });
});

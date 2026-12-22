import { describe, expect, test } from "bun:test";
import { previewSize } from "../intake.files.kinds";
import {
  fileObjectKeys,
  organisationFolder,
  placeOf,
} from "./file-objects.utils";

describe("a report file's objects", () => {
  test("are under the organisation's folder", () => {
    expect(organisationFolder("o1")).toBe("organisations/o1");
    expect(placeOf("o1")("k1")).toStartWith("organisations/o1/");
  });
  test("are every object the key can name", () => {
    const place = placeOf("o1");
    expect(fileObjectKeys("o1", "k1")).toEqual([
      place("k1"),
      place("k1", "full"),
      place("k1", previewSize),
    ]);
  });
});

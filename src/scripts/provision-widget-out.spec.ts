import { describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkOut, writeOut } from "./provision-widget-out";

function inTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "pulsarix-out-"));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("checkOut", () => {
  test("a missing file is free to create", () => {
    inTempDir((dir) => expect(checkOut(join(dir, ".env"))).toBeNull());
  });

  test("a PULSARIX-only file hands back its secret line", () => {
    inTempDir((dir) => {
      const path = join(dir, ".env");
      writeFileSync(
        path,
        "PULSARIX_PROJECT_KEY=pk\nPULSARIX_IDENTITY_SECRET=s\n",
      );
      expect(checkOut(path)).toEqual({
        key: "pk",
        secret: "PULSARIX_IDENTITY_SECRET=s",
      });
    });
  });

  test("a file with foreign lines is refused", () => {
    inTempDir((dir) => {
      const path = join(dir, ".env");
      writeFileSync(path, "PULSARIX_PROJECT_KEY=pk\nOTHER=1\n");
      expect(() => checkOut(path)).toThrow("refusing to overwrite");
    });
  });

  test("a missing directory is refused before anything is written", () => {
    inTempDir((dir) => {
      expect(() => checkOut(join(dir, "nope", ".env"))).toThrow();
    });
  });
});

describe("writeOut", () => {
  test("writes mode 0600 and leaves no temp file", () => {
    inTempDir((dir) => {
      const path = join(dir, ".env");
      writeOut(path, ["PULSARIX_PROJECT_KEY=pk"]);
      expect(readFileSync(path, "utf8")).toBe("PULSARIX_PROJECT_KEY=pk\n");
      expect(statSync(path).mode & 0o777).toBe(0o600);
      expect(readdirSync(dir)).toEqual([".env"]);
    });
  });
});

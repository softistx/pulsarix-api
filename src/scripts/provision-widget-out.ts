import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  existsSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync,
} from "node:fs";
import { dirname, join } from "node:path";

const OWN_LINE = /^PULSARIX_[A-Z_]+=.*$/;
const KEY_LINE = /^PULSARIX_PROJECT_KEY=.+$/;
const SECRET_LINE = /^PULSARIX_IDENTITY_SECRET=.+$/;

// The file the operator asked for, checked before anything is written to the
// database: it may be created, or rewritten when it holds only PULSARIX_*
// lines (a previous run's output). Anything else is never overwritten.
// Returns the key and identity-secret lines it holds, so a rewrite keeps the
// secret only for the same key.
export function checkOut(
  path: string,
): { key: string | null; secret: string | null } | null {
  // A missing or read-only directory is found now, not after the secret exists.
  accessSync(dirname(path), constants.W_OK);
  if (!existsSync(path)) return null;
  const lines = readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (!lines.every((line) => OWN_LINE.test(line))) {
    throw new Error(
      `--out ${path} exists and holds more than PULSARIX_* lines: refusing to overwrite it`,
    );
  }
  const key = lines.find((line) => KEY_LINE.test(line));
  return {
    key: key?.slice("PULSARIX_PROJECT_KEY=".length) ?? null,
    secret: lines.find((line) => SECRET_LINE.test(line)) ?? null,
  };
}

// Mode 0600 from the first byte (exclusive create of a temp file in the same
// directory), then renamed over the target: a reader never sees a partial file.
export function writeOut(path: string, lines: string[]): void {
  const temp = join(dirname(path), `.${crypto.randomUUID()}.pulsarix.tmp`);
  try {
    const fd = openSync(temp, "wx", 0o600);
    try {
      writeSync(fd, `${lines.join("\n")}\n`);
    } finally {
      closeSync(fd);
    }
    chmodSync(temp, 0o600);
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

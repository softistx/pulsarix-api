import { describe, expect, test } from "bun:test";
import {
  backupEnabled,
  backupEnabledProblem,
  backupLine,
  backupMode,
  backupProblems,
  prefixProblem,
} from "./backup";

describe("backupProblems", () => {
  const ok = {
    BACKUP_S3_ENDPOINT: "https://s3.example.com",
    BACKUP_S3_BUCKET: "pulsarix-backup",
    BACKUP_S3_ACCESS_KEY: "key",
    BACKUP_S3_SECRET_KEY: "secret",
    MONGO_BACKUP_PASSWORD: "0123abcd",
  };
  test("a complete set, with or without the optional ones, is fine", () => {
    expect(backupProblems(ok)).toEqual([]);
    expect(
      backupProblems({
        ...ok,
        BACKUP_HOUR: "00",
        BACKUP_RETENTION_DAYS: "7",
        BACKUP_S3_PREFIX: "pulsarix-demo/a",
      }),
    ).toEqual([]);
  });
  test("no BACKUP_S3_* at all is the local mode: only the password is needed", () => {
    const local = { MONGO_BACKUP_PASSWORD: "0123abcd" };
    const empty = {
      ...local,
      BACKUP_S3_ENDPOINT: "",
      BACKUP_S3_BUCKET: "",
      BACKUP_S3_ACCESS_KEY: "",
      BACKUP_S3_SECRET_KEY: "",
    };
    for (const values of [local, empty]) {
      expect(backupMode(values)).toBe("local");
      expect(backupProblems(values)).toEqual([]);
    }
    expect(backupProblems({})).toHaveLength(1);
  });
  test("all four is the offsite mode; a partial or CHANGE_ME set is refused", () => {
    expect(backupMode(ok)).toBe("offsite");
    const one = {
      BACKUP_S3_BUCKET: "b",
      MONGO_BACKUP_PASSWORD: "0123abcd",
    };
    expect(backupMode(one)).toBe("offsite");
    expect(backupProblems(one)).toHaveLength(3);
    const unfilled = {
      ...one,
      BACKUP_S3_ENDPOINT: "CHANGE_ME",
      BACKUP_S3_BUCKET: "CHANGE_ME",
      BACKUP_S3_ACCESS_KEY: "CHANGE_ME",
      BACKUP_S3_SECRET_KEY: "CHANGE_ME",
    };
    expect(backupMode(unfilled)).toBe("offsite");
    expect(backupProblems(unfilled)).toHaveLength(4);
  });
  test("each missing, empty or CHANGE_ME BACKUP_S3_* is named", () => {
    const problems = backupProblems({
      ...ok,
      BACKUP_S3_BUCKET: "",
      BACKUP_S3_SECRET_KEY: "CHANGE_ME",
    });
    expect(problems).toHaveLength(2);
    expect(problems.join()).toContain("BACKUP_S3_BUCKET");
    expect(problems.join()).toContain("BACKUP_S3_SECRET_KEY");
  });
  test("MONGO_BACKUP_PASSWORD is required and must be URL safe", () => {
    const { MONGO_BACKUP_PASSWORD: _, ...without } = ok;
    expect(backupProblems(without)).toEqual([
      "MONGO_BACKUP_PASSWORD is required (the password of the Mongo user with the backup role)",
    ]);
    expect(
      backupProblems({ ...ok, MONGO_BACKUP_PASSWORD: "CHANGE_ME" }),
    ).toHaveLength(1);
    expect(backupProblems({ ...ok, MONGO_BACKUP_PASSWORD: "a@b/c" })).toEqual([
      "MONGO_BACKUP_PASSWORD must use letters, digits, . _ ~ - only (it sits in a URL): openssl rand -hex 24",
    ]);
  });
  test("the endpoint must be an http(s) URL", () => {
    expect(
      backupProblems({ ...ok, BACKUP_S3_ENDPOINT: "s3.example.com" }),
    ).toEqual(["BACKUP_S3_ENDPOINT must be an http:// or https:// URL"]);
  });
  test("BACKUP_HOUR is 00 to 23, two digits", () => {
    for (const h of ["00", "03", "19", "23"])
      expect(backupProblems({ ...ok, BACKUP_HOUR: h })).toEqual([]);
    for (const h of ["24", "3", "-1", "ab", "003"])
      expect(backupProblems({ ...ok, BACKUP_HOUR: h })).toHaveLength(1);
  });
  test("retention is a positive number and the prefix a plain path", () => {
    expect(backupProblems({ ...ok, BACKUP_RETENTION_DAYS: "0" })).toHaveLength(
      1,
    );
    expect(backupProblems({ ...ok, BACKUP_RETENTION_DAYS: "x" })).toHaveLength(
      1,
    );
    expect(backupProblems({ ...ok, BACKUP_S3_PREFIX: "a b" })).toHaveLength(1);
    expect(backupProblems({ ...ok, BACKUP_S3_PREFIX: "../x" })).toHaveLength(1);
    expect(backupProblems({ ...ok, BACKUP_S3_PREFIX: "a/./b" })).toHaveLength(
      1,
    );
  });
});

describe("BACKUP_ENABLED", () => {
  test("only true turns the backup on; absent, empty and false leave it off", () => {
    expect(backupEnabled({ BACKUP_ENABLED: "true" })).toBe(true);
    for (const values of [
      {},
      { BACKUP_ENABLED: "" },
      { BACKUP_ENABLED: "false" },
    ]) {
      expect(backupEnabled(values)).toBe(false);
      expect(backupEnabledProblem(values)).toBeUndefined();
    }
  });
  test("any other value is a problem", () => {
    for (const value of ["1", "yes", "TRUE", "CHANGE_ME"])
      expect(backupEnabledProblem({ BACKUP_ENABLED: value })).toContain(
        "BACKUP_ENABLED must be true or false",
      );
  });
  test("the line names the mode", () => {
    expect(backupLine("local")).toBe("backup: local only");
    expect(backupLine("offsite")).toBe("backup: local and offsite");
  });
});

describe("prefixProblem", () => {
  test("accepts plain paths, refuses spaces, empty segments, . and ..", () => {
    for (const p of ["pulsarix", "pulsarix-demo", "a/b.c_d"])
      expect(prefixProblem(p)).toBeUndefined();
    for (const p of ["", "a b", "/a", "a//b", "a/", ".", "..", "a/../b"])
      expect(prefixProblem(p)).toBeDefined();
  });
});

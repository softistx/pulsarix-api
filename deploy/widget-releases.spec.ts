import { describe, expect, test } from "bun:test";
import {
  bundleOf,
  decideSmoke,
  isReleaseId,
  pickRollbackTarget,
  planRetention,
  pruneReleases,
  releaseId,
  type SmokeResponse,
  smokeTest,
} from "./widget-releases";

const ids = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `20261201T0000${String(i).padStart(2, "0")}Z-h${i}`,
  );

describe("releaseId", () => {
  test("sorts by time and carries the bundle hash", () => {
    expect(
      releaseId(new Date("2026-12-12T10:15:00.123Z"), "widget.2n3kf1ay.js"),
    ).toBe("20261212T101500Z-2n3kf1ay");
    expect(releaseId(new Date("2026-12-12T10:15:00Z"), undefined)).toBe(
      "20261212T101500Z-nohash",
    );
    expect(isReleaseId("20261212T101500Z-2n3kf1ay")).toBe(true);
    expect(isReleaseId(".DS_Store")).toBe(false);
  });
});

describe("planRetention", () => {
  test("keeps the newest 5 and removes the rest", () => {
    const all = ids(8);
    const plan = planRetention({ ids: [...all].reverse() });
    expect(plan.keep).toEqual(all.slice(3));
    expect(plan.remove).toEqual(all.slice(0, 3));
  });
  test("keeps everything below the limit and ignores foreign names", () => {
    const plan = planRetention({ ids: [...ids(3), "notes.txt"] });
    expect(plan.remove).toEqual([]);
    expect(plan.keep).toHaveLength(3);
  });
  test("never removes a protected (live) release", () => {
    const all = ids(7);
    const plan = planRetention({ ids: all, protect: [all[0] as string] });
    expect(plan.remove).toEqual([all[1] as string]);
    expect(plan.keep).toContain(all[0] as string);
  });
});

describe("pruneReleases", () => {
  test("removes the old ones through the injected fs", async () => {
    const all = ids(7);
    const removed: string[] = [];
    const out = await pruneReleases(
      { list: async () => all, remove: async (p) => void removed.push(p) },
      "/w/releases",
    );
    expect(out).toEqual(all.slice(0, 2));
    expect(removed).toEqual(all.slice(0, 2).map((i) => `/w/releases/${i}`));
  });
});

const rel = (id: string, widget: string) => ({ id, widget });
const R = [
  rel("20261201T000000Z-aaa", "widget.aaa.js"),
  rel("20261202T000000Z-bbb", "widget.bbb.js"),
  rel("20261203T000000Z-ccc", "widget.ccc.js"),
];

describe("pickRollbackTarget", () => {
  test("restores the release before the live one", () => {
    expect(pickRollbackTarget({ releases: R, live: "widget.ccc.js" })).toEqual({
      ok: true,
      id: "20261202T000000Z-bbb",
    });
  });
  test("after a rollback it goes one further back, not forward", () => {
    expect(pickRollbackTarget({ releases: R, live: "widget.bbb.js" })).toEqual({
      ok: true,
      id: "20261201T000000Z-aaa",
    });
  });
  test("skips a redeploy of the same build", () => {
    const releases = [...R, rel("20261204T000000Z-ccc", "widget.ccc.js")];
    expect(pickRollbackTarget({ releases, live: "widget.ccc.js" })).toEqual({
      ok: true,
      id: "20261202T000000Z-bbb",
    });
  });
  test("with an unknown live bundle, takes the newest release", () => {
    expect(pickRollbackTarget({ releases: R, live: undefined })).toEqual({
      ok: true,
      id: "20261203T000000Z-ccc",
    });
  });
  test("refuses when the oldest is live or nothing is kept", () => {
    expect(pickRollbackTarget({ releases: R, live: "widget.aaa.js" }).ok).toBe(
      false,
    );
    expect(pickRollbackTarget({ releases: [], live: undefined }).ok).toBe(
      false,
    );
  });
  test("a named release: exact id or unique hash, else a clear refusal", () => {
    expect(
      pickRollbackTarget({ releases: R, live: "widget.ccc.js", named: "aaa" }),
    ).toEqual({ ok: true, id: "20261201T000000Z-aaa" });
    expect(
      pickRollbackTarget({
        releases: R,
        live: undefined,
        named: "20261202T000000Z-bbb",
      }),
    ).toEqual({ ok: true, id: "20261202T000000Z-bbb" });
    const missing = pickRollbackTarget({
      releases: R,
      live: undefined,
      named: "zzz",
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reason).toContain("20261203T000000Z-ccc");
  });
});

const js = "text/javascript; charset=utf-8";
const loaderBody = `window.PulsarixWidget={};import(f+"widget.abc123.js")`;
const ok = (body: string, contentType = js, status = 200): SmokeResponse => ({
  status,
  contentType,
  body,
});
const bigBundle = "x".repeat(2000);

describe("bundleOf", () => {
  test("reads the bundle the loader imports", () => {
    expect(bundleOf(loaderBody)).toBe("widget.abc123.js");
    expect(bundleOf("nothing")).toBeUndefined();
  });
});

describe("decideSmoke", () => {
  const good = {
    loader: ok(loaderBody),
    bundle: ok(bigBundle),
    bundleName: "widget.abc123.js",
  };
  test("passes a 200 JavaScript loader with the marker and a real bundle", () => {
    expect(decideSmoke(good)).toEqual({ ok: true, bundle: "widget.abc123.js" });
  });
  test.each([
    ["loader 404", { ...good, loader: ok("", js, 404) }, "404"],
    [
      "loader html",
      { ...good, loader: ok(loaderBody, "text/html") },
      "not JavaScript",
    ],
    [
      "no marker",
      { ...good, loader: ok("import('widget.abc123.js')".replace("'", '"')) },
      "contract marker",
    ],
    [
      "no bundle named",
      { ...good, bundleName: undefined, bundle: undefined },
      "names no widget bundle",
    ],
    ["bundle 404", { ...good, bundle: ok("", js, 404) }, "404"],
    [
      "bundle html",
      { ...good, bundle: ok(bigBundle, "text/html") },
      "not JavaScript",
    ],
    ["bundle tiny", { ...good, bundle: ok("x") }, "bytes"],
  ])("fails: %s", (_name, input, reason) => {
    const verdict = decideSmoke(input);
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.reason).toContain(reason);
  });
});

describe("smokeTest", () => {
  test("fetches the loader then its bundle, both cache-busted", async () => {
    const seen: string[] = [];
    const verdict = await smokeTest({
      base: "https://app.example/",
      nonce: "n1",
      fetch: async (url) => {
        seen.push(url);
        return url.includes("/loader.js") ? ok(loaderBody) : ok(bigBundle);
      },
    });
    expect(verdict.ok).toBe(true);
    expect(seen).toEqual([
      "https://app.example/widget/v1/loader.js?smoke=n1",
      "https://app.example/widget/v1/widget.abc123.js?smoke=n1",
    ]);
  });
  test("a network error is a failed verdict, not a throw", async () => {
    const verdict = await smokeTest({
      base: "https://app.example",
      nonce: "n",
      fetch: async () => {
        throw new Error("ECONNRESET");
      },
    });
    expect(verdict).toEqual({
      ok: false,
      reason: "request failed: ECONNRESET",
    });
  });
});

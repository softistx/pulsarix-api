import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import { withForms } from "~/forms";
import { tenancy } from "../../../config/db";
import { TranslationUsageService } from "./translation-usage.service";

const kit = authApp();
const now = new Date("2026-03-10T12:00:00Z");

async function setup() {
  const { organisation } = await withForms(kit);
  return new TranslationUsageService(await tenancy.databaseOf(organisation.id));
}

describe("the translation usage", () => {
  test("two calls at once never pass the cap together", async () => {
    const usage = await setup();
    const both = await Promise.all([
      usage.reserve("2026-03", 60, 100),
      usage.reserve("2026-03", 60, 100),
    ]);
    expect(both.sort()).toEqual(["busy", "reserved"]);
    await usage.settle("2026-03", 60, 50);
    expect(await usage.read(now, 100)).toEqual({
      month: "2026-03",
      used: 50,
      cap: 100,
      reached: false,
    });
  });

  test("a refused call stops the month, a raised cap opens it", async () => {
    const usage = await setup();
    expect(await usage.reserve("2026-03", 101, 100)).toBe("full");
    expect((await usage.read(now, 100)).reached).toBe(true);
    expect((await usage.read(now, 200)).reached).toBe(false);
    expect(await usage.reserve("2026-03", 101, 200)).toBe("reserved");
  });
});

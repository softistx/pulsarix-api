import { describe, expect, test } from "bun:test";
import {
  billed,
  Organisation,
  ProjectSettings,
  SetProject,
  SetSettings,
  Settings,
} from "~/billing";
import { codeOf } from "~/http";
import { Archive } from "~/projects";
import { Enable, tracked } from "~/time-entries";

describe("the billing option", () => {
  test("needs time tracking and a currency, and holds time tracking on", async () => {
    const { asOwner } = await tracked(false);
    const set = (input: Record<string, unknown>) =>
      asOwner.attempt(Organisation, { input });
    expect(codeOf(await set({ billing: true, currency: "EUR" }))).toBe(
      "organisations.errors.billing-needs-time-tracking",
    );
    await asOwner.call(Enable, { on: true });
    expect(codeOf(await set({ billing: true }))).toBe(
      "organisations.errors.billing-needs-currency",
    );
    expect(
      (await set({ billing: true, currency: "ZZZ" })).errors,
    ).toBeDefined();
    await asOwner.call(Organisation, {
      input: { billing: true, currency: "XAF" },
    });
    expect(codeOf(await set({ timeTracking: false }))).toBe(
      "organisations.errors.billing-needs-time-tracking",
    );
    await asOwner.call(Organisation, { input: { billing: false } });
    expect((await set({ timeTracking: false })).errors).toBeUndefined();
  });
});

describe("billing settings", () => {
  test("are refused while billing is off", async () => {
    const { asOwner, projectId } = await billed(false);
    for (const attempt of [
      await asOwner.attempt(Settings),
      await asOwner.attempt(SetSettings, { input: { defaultHourlyRate: 1 } }),
      await asOwner.attempt(ProjectSettings, { projectId }),
      await asOwner.attempt(SetProject, { projectId, input: {} }),
    ]) {
      expect(codeOf(attempt)).toBe("billing.errors.disabled");
    }
  });

  test("are read and written by owners and admins only", async () => {
    const { asMember, asViewer, asAdmin, projectId } = await billed();
    for (const client of [asMember, asViewer]) {
      for (const attempt of [
        await client.attempt(Settings),
        await client.attempt(SetSettings, {
          input: { defaultHourlyRate: 1 },
        }),
        await client.attempt(ProjectSettings, { projectId }),
        await client.attempt(SetProject, { projectId, input: {} }),
      ]) {
        expect(codeOf(attempt)).toBe("auth.errors.forbidden");
        expect(JSON.stringify(attempt.data ?? null)).not.toContain("Rate");
      }
    }
    expect(await asAdmin.call<unknown>(Settings)).toEqual({
      billingSettings: { currency: "EUR", defaultHourlyRate: null },
    });
  });

  test("keep what is left out, clear a null rate and refuse bad values", async () => {
    const { asOwner, member, projectId, setProject } = await billed();
    await setProject(projectId, {
      billable: true,
      hourlyRate: 5000,
      memberRates: [{ accountId: member.id, rate: 0 }],
      roundingMinutes: 15,
    });
    await setProject(projectId, { hourlyRate: null });
    expect(await asOwner.call<unknown>(ProjectSettings, { projectId })).toEqual(
      {
        projectBillingSettings: {
          billable: true,
          hourlyRate: null,
          memberRates: [{ accountId: member.id, rate: 0 }],
          roundingMinutes: 15,
        },
      },
    );
    const one = { accountId: member.id, rate: 1 };
    for (const input of [
      { hourlyRate: -1 },
      { hourlyRate: 1_000_000_001 },
      { roundingMinutes: 7 },
      { billable: null },
      { memberRates: [one, one] },
    ]) {
      const bad = await asOwner.attempt(SetProject, { projectId, input });
      expect(bad.errors).toBeDefined();
    }
    const stranger = await asOwner.attempt(SetProject, {
      projectId,
      input: { memberRates: [{ accountId: "nobody", rate: 1 }] },
    });
    expect(codeOf(stranger)).toBe("billing.errors.unknown-member");
    for (const input of [{ currency: null }, { defaultHourlyRate: -1 }]) {
      const bad = await asOwner.attempt(SetSettings, { input });
      expect(bad.errors).toBeDefined();
    }
    await asOwner.call(Archive, { id: projectId });
    const archived = await asOwner.attempt(SetProject, {
      projectId,
      input: { billable: false },
    });
    expect(codeOf(archived)).toBe("issues.errors.project-archived");
  });
});

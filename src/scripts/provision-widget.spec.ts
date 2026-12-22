import { describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coreMongo, tenancy } from "../config/db";
import { provisionOrganisation } from "../core/organisations";
import { SYSTEM_ACTOR } from "../core/shared/actors";
import { openIdentitySecret } from "../modules/intake/utils/identity-secrets.utils";
import { parseProvisionArgs } from "./provision-widget";
import { projectKeyOf, provisionWidget } from "./provision-widget-key";

const deps = { core: coreMongo, tenancy };
const base = [
  "--organisation",
  "acme",
  "--project",
  "Acme app",
  "--origin",
  "https://app.acme.test",
];

async function organisation() {
  const slug = `pw-${crypto.randomUUID().slice(0, 8)}`;
  await provisionOrganisation(tenancy, { slug, name: slug }, SYSTEM_ACTOR);
  return slug;
}
const outPath = () => join(mkdtempSync(join(tmpdir(), "pw-")), "pulsarix.env");
const input = (slug: string, out: string, extra = {}) => ({
  organisation: slug,
  project: "Acme app",
  projectKey: undefined,
  origins: ["https://app.acme.test"],
  files: true,
  identity: true,
  rotateIdentity: false,
  out,
  ...extra,
});

describe("parseProvisionArgs", () => {
  test("leaves files unset and collects origins", () => {
    const parsed = parseProvisionArgs([
      ...base,
      "--origin",
      "http://localhost:3000",
      "--identity",
      "--out",
      "/tmp/x",
    ]);
    expect(parsed).toMatchObject({
      organisation: "acme",
      identity: true,
      rotateIdentity: false,
      origins: ["https://app.acme.test", "http://localhost:3000"],
    });
  });
  test("refuses missing, bad --files, and --identity without --out", () => {
    expect(() => parseProvisionArgs(["--project", "x"])).toThrow(/missing/);
    expect(() => parseProvisionArgs([...base, "--files", "maybe"])).toThrow(
      /on or off/,
    );
    expect(() => parseProvisionArgs([...base, "--identity"])).toThrow(/--out/);
  });
  test("derives a project key from the name", () => {
    expect(projectKeyOf("Acme app")).toBe("AC");
    expect(projectKeyOf("Storefront")).toBe("ST");
    expect(projectKeyOf("1 é")).toMatch(/^[A-Z][A-Z0-9]{1,9}$/);
  });
  test("a taken key moves to the next consonant, then to 3 letters", () => {
    expect(projectKeyOf("Acme", new Set(["AC"]))).toBe("AM");
    expect(projectKeyOf("Acme", new Set(["AC", "AM"]))).toBe("ACM");
    expect(projectKeyOf("Ai", new Set())).toBe("AI");
    expect(projectKeyOf("Ai", new Set(["AI"]))).toBe("AI2");
  });
});

describe("provisionWidget", () => {
  test("creates project, key and secret; file is 0600 and output has no secret", async () => {
    const slug = await organisation();
    const out = outPath();
    const result = await provisionWidget(deps, input(slug, out));
    expect(result).toMatchObject({
      projectCreated: true,
      keyCreated: true,
      secretWritten: true,
      files: true,
    });
    const text = readFileSync(out, "utf8");
    const secret = /PULSARIX_IDENTITY_SECRET=(\S+)/.exec(text)?.[1] as string;
    expect(text).toContain(`PULSARIX_PROJECT_KEY=${result.publicKey}`);
    expect(statSync(out).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(out, ".."))).toEqual(["pulsarix.env"]);
    expect(JSON.stringify(result)).not.toContain(secret);
    const stored = await coreMongo.db.widgetKeys.findFirst({
      publicKey: result.publicKey,
    });
    expect(stored?.identitySecret).not.toContain(secret);
    expect(
      openIdentitySecret(stored?.identitySecret as string, result.keyId),
    ).toBe(secret);
  }, 30_000);

  test("reuses, unions origins, applies --files, keeps the secret", async () => {
    const slug = await organisation();
    const out = outPath();
    const first = await provisionWidget(deps, input(slug, out));
    const secretLine = readFileSync(out, "utf8")
      .split("\n")
      .find((l) => l.startsWith("PULSARIX_IDENTITY_SECRET"));
    const second = await provisionWidget(
      deps,
      input(slug, out, {
        origins: ["https://other.acme.test", "http://localhost:5173"],
        files: false,
      }),
    );
    expect(second).toMatchObject({
      projectCreated: false,
      keyCreated: false,
      projectId: first.projectId,
      keyId: first.keyId,
      secretWritten: false,
      secretKept: true,
      files: false,
    });
    expect(second.origins.sort()).toEqual(
      [
        "https://app.acme.test",
        "https://other.acme.test",
        "http://localhost:5173",
      ].sort(),
    );
    const text = readFileSync(out, "utf8");
    expect(text).toContain(secretLine as string);
    const third = await provisionWidget(
      deps,
      input(slug, out, { files: undefined }),
    );
    expect(third.files).toBe(false);
    const rotated = await provisionWidget(
      deps,
      input(slug, out, { rotateIdentity: true }),
    );
    expect(rotated.secretWritten).toBe(true);
    expect(readFileSync(out, "utf8")).not.toContain(secretLine as string);
  }, 30_000);

  test("refuses a plain http origin, unknown org and a foreign --out", async () => {
    const slug = await organisation();
    await expect(
      provisionWidget(
        deps,
        input(slug, outPath(), { origins: ["http://acme.test"] }),
      ),
    ).rejects.toThrow();
    await expect(
      provisionWidget(deps, input("nope-missing", outPath())),
    ).rejects.toThrow(/does not exist/);
    const out = outPath();
    writeFileSync(out, "something else\n");
    await expect(provisionWidget(deps, input(slug, out))).rejects.toThrow(
      /refusing/,
    );
    expect(readFileSync(out, "utf8")).toBe("something else\n");
  }, 30_000);

  test("the CLI never prints the secret on stdout or stderr", async () => {
    const slug = await organisation();
    const out = outPath();
    const run = async () => {
      const proc = Bun.spawn(
        [
          "bun",
          "src/scripts/provision-widget.ts",
          "--organisation",
          slug,
          "--project",
          "Acme app",
          "--origin",
          "https://app.acme.test",
          "--identity",
          "--rotate-identity",
          "--out",
          out,
        ],
        { env: process.env, stdout: "pipe", stderr: "pipe" },
      );
      const [stdout, stderr, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ]);
      return { stdout, stderr, code };
    };
    const first = await run();
    expect(first.code).toBe(0);
    const secret = readFileSync(out, "utf8")
      .split("\n")
      .find((l) => l.startsWith("PULSARIX_IDENTITY_SECRET="))
      ?.split("=")[1];
    expect(secret?.length).toBeGreaterThan(10);
    expect(first.stdout).toContain("identity secret written: yes");
    expect(first.stdout + first.stderr).not.toContain(secret as string);
    const refused = await run().then(async () => {
      writeFileSync(out, "FOREIGN=1\n");
      return run();
    });
    expect(refused.code).toBe(1);
    expect(refused.stdout + refused.stderr).not.toContain(secret as string);
  }, 60_000);
});

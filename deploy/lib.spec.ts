import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  bumailKeyChownArgs,
  bumailKeyExists,
  bumailKeyPath,
  captchaSecretChownArgs,
  captchaSecretPath,
  captchaSecretProblem,
  composeEnv,
  composeFiles,
  DEPLOY_DIR,
  mongoRootUri,
  parseEnv,
  resolvePrefix,
} from "./lib";
import { keyMountStale } from "./lib-bumail";

describe("parseEnv", () => {
  test("skips comments and blanks, strips one pair of quotes", () => {
    expect(parseEnv("# c\n\nA=1\nB=\"two words\"\nC='x'\n")).toEqual({
      A: "1",
      B: "two words",
      C: "x",
    });
  });

  test("drops an inline comment of an unquoted value, as compose does", () => {
    expect(parseEnv("A=value # note\nB=a#b\nC=\n")).toEqual({
      A: "value",
      B: "a#b",
      C: "",
    });
  });

  test("a quoted value keeps its # and ends at the closing quote", () => {
    expect(parseEnv("A=\"x # y\" # note\nB='p q'\n")).toEqual({
      A: "x # y",
      B: "p q",
    });
  });
});

describe("composeEnv", () => {
  test("unsets the shell exports the file defines, keeps the others", () => {
    const env = composeEnv(
      { REDIS_PASSWORD: "stale", PATH: "/bin", HOME: "/h" },
      { REDIS_PASSWORD: "fresh" },
      "",
    );
    expect(env).toEqual({ PATH: "/bin", HOME: "/h", STACK_PREFIX: "" });
    expect("REDIS_PASSWORD" in env).toBe(false);
  });

  test("never carries the file's values: compose reads them from --env-file", () => {
    const env = composeEnv({}, { A: "1 # inline" }, "demo");
    expect(env).toEqual({ STACK_PREFIX: "demo" });
  });

  test("STACK_PREFIX is the resolved prefix, whatever the shell exported", () => {
    expect(composeEnv({ STACK_PREFIX: "stale" }, {}, "")["STACK_PREFIX"]).toBe(
      "",
    );
    expect(
      composeEnv({ STACK_PREFIX: "stale" }, { STACK_PREFIX: "x" }, "x")[
        "STACK_PREFIX"
      ],
    ).toBe("x");
  });
});

describe("resolvePrefix", () => {
  test("the flag fills an empty prefix, the file's value is the default", () => {
    expect(resolvePrefix("demo", undefined)).toBe("demo");
    expect(resolvePrefix("demo", "")).toBe("demo");
    expect(resolvePrefix(undefined, "demo")).toBe("demo");
    expect(resolvePrefix(undefined, undefined)).toBe("");
    expect(resolvePrefix("demo", "demo")).toBe("demo");
  });

  test("a flag that differs from a non-empty STACK_PREFIX is refused", () => {
    expect(() => resolvePrefix("demo", "prod2")).toThrow(
      /differs from STACK_PREFIX=prod2/,
    );
  });
});

// Compose interpolation, written without a template-looking string.
const v = (expr: string) => ["$", "{", expr, "}"].join("");

describe("the compose file", () => {
  // Comment lines apart: they cite names that are not configuration.
  const compose = readFileSync(join(DEPLOY_DIR, "docker-compose.yaml"), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("#"))
    .join("\n");
  const example = parseEnv(
    readFileSync(join(DEPLOY_DIR, ".env.example"), "utf8"),
  );

  test("publishes no port and has no jobs or media router", () => {
    expect(compose).not.toMatch(/^\s+ports:/m);
    expect(compose).not.toContain("MCP_HOSTNAME");
    expect(compose).not.toContain("MEDIA_HOSTNAME");
    const rules = compose.split("\n").filter((l) => l.includes(".rule="));
    // The API's /public/ router, the widget files' fallback and the UI's.
    expect(rules).toHaveLength(3);
    for (const rule of rules)
      expect(rule).toContain(`Host(\`${v("UI_HOSTNAME:?")}\`)`);
  });

  test("a widget file asked for while the UI restarts gets an answer no cache keeps", () => {
    const fallback = compose
      .split("\n")
      .filter((l) => l.includes("pulsarix-widget-fallback."));
    expect(fallback.some((l) => l.includes("PathPrefix(`/widget/`)"))).toBe(
      true,
    );
    // Below the UI's router, whose default priority is its rule's length.
    expect(fallback.some((l) => l.endsWith(".priority=1"))).toBe(true);
    expect(fallback.some((l) => l.endsWith("pulsarix-no-store"))).toBe(true);
    expect(compose).toContain(
      "pulsarix-no-store.headers.customresponseheaders.Cache-Control=no-store",
    );
  });

  test("Clavix: the webhook path reaches the API, the four secrets are mounted by file", () => {
    const api = compose
      .split("\n")
      .find((l) => l.includes("pulsarix-api.rule="));
    expect(api).toContain("Path(`/webhooks/clavix`)");
    // MCP: the endpoint and its RFC 9728 metadata, on the public host.
    expect(api).toContain("Path(`/mcp`)");
    expect(api).toContain(
      "PathPrefix(`/.well-known/oauth-protected-resource`)",
    );
    for (const name of [
      "pulsarix-client-secret",
      "pulsarix-session-secret",
      "pulsarix-webhook-secret",
      "pulsarix-machine-client-secret",
    ]) {
      expect(compose).toContain(`  ${name}:\n    file: `);
    }
    expect(compose).toContain(
      "CLAVIX_WEBHOOK_SECRET_FILE: /run/secrets/pulsarix-webhook-secret",
    );
    // The machine client's scope is requested in code, never a variable.
    expect(compose).not.toContain("CLAVIX_MACHINE_SCOPE");
  });

  test("every required variable is listed in .env.example", () => {
    const required = [...compose.matchAll(/\$\{([A-Z0-9_]+):\?/g)].map(
      (m) => m[1] as string,
    );
    expect(required.length).toBeGreaterThan(5);
    for (const name of required) expect(name in example).toBe(true);
  });

  test("container names start with pulsarix-, never another product's", () => {
    expect(compose).not.toContain("self-learning-");
    const names = [...compose.matchAll(/container_name: (\S+)/g)].map(
      (m) => m[1] as string,
    );
    expect(names.length).toBe(8);
    const prefix = `${v(`STACK_PREFIX:+${v("STACK_PREFIX")}-`)}pulsarix-`;
    for (const n of names) expect(n.startsWith(prefix)).toBe(true);
  });
});

describe("mongoRootUri", () => {
  test("names the replica set and the auth database, with no database in the path", () => {
    expect(mongoRootUri("demo-", "pw")).toBe(
      "mongodb://root:pw@demo-pulsarix-mongo:27017/?replicaSet=rs0&authSource=admin",
    );
  });
});

describe("the bumail key override", () => {
  test("added only when the key file exists, never opened", () => {
    const seen: string[] = [];
    const exists = (path: string) => {
      seen.push(path);
      return false;
    };
    expect(composeFiles({}, exists)).toEqual([
      "-f",
      join(DEPLOY_DIR, "docker-compose.yaml"),
    ]);
    expect(seen).toEqual([
      join(DEPLOY_DIR, "secrets/bumail.key"),
      join(DEPLOY_DIR, "secrets/anthropic.key"),
      join(DEPLOY_DIR, "secrets/vapid.json"),
    ]);
    const bumail = (path: string) => path.endsWith("bumail.key");
    expect(composeFiles({}, bumail)).toEqual([
      "-f",
      join(DEPLOY_DIR, "docker-compose.yaml"),
      "-f",
      join(DEPLOY_DIR, "docker-compose.bumail.yaml"),
    ]);
  });

  test("a container is recreated for the key only when its inode is not the host's, or unknown", () => {
    expect(keyMountStale("42", "42")).toBe(false);
    expect(keyMountStale("43", "42")).toBe(true);
    expect(keyMountStale(undefined, "42")).toBe(true);
    expect(keyMountStale("42", undefined)).toBe(true);
    expect(keyMountStale(undefined, undefined)).toBe(true);
  });

  test("bumailKeyExists only tests the path", () => {
    expect(bumailKeyExists({}, () => true)).toBe(true);
    expect(bumailKeyExists({}, () => false)).toBe(false);
  });

  test("BUMAIL_KEY_FILE moves the host path", () => {
    expect(bumailKeyPath({ BUMAIL_KEY_FILE: "/srv/k/bumail.key" })).toBe(
      "/srv/k/bumail.key",
    );
  });

  test("the chown one-shot runs as root from the api image, on the key file only", () => {
    const args = bumailKeyChownArgs(
      { BUMAIL_KEY_FILE: "/srv/k/bumail.key" },
      "demo-",
    );
    expect(args.slice(0, 3)).toEqual(["run", "--rm", "--user"]);
    expect(args).toContain("demo-pulsarix-api:local");
    expect(args).toContain("/srv/k:/s");
    expect(args).toContain("none");
    expect(args.at(-1)).toBe("bumail.key");
    expect(args.join(" ")).not.toContain("sudo");
  });

  test("the override mounts the secret read-only through BUMAIL_API_KEY_FILE and joins bumail-internal beside proxy", () => {
    const override = readFileSync(
      join(DEPLOY_DIR, "docker-compose.bumail.yaml"),
      "utf8",
    );
    expect(override).toContain("BUMAIL_API_KEY_FILE: /run/secrets/bumail_key");
    expect(override).toMatch(/- proxy\n\s+- bumail-internal/);
    expect(override).toMatch(/bumail-internal:\n\s+external: true/);
    expect(override).toContain("./secrets/bumail.key");
  });

  test("the override gives the ui the same key, keeping its two networks", () => {
    const { services } = Bun.YAML.parse(
      readFileSync(join(DEPLOY_DIR, "docker-compose.bumail.yaml"), "utf8"),
    ) as { services: Record<string, unknown> };
    expect(services["ui"]).toEqual({
      environment: { BUMAIL_API_KEY_FILE: "/run/secrets/bumail_key" },
      networks: ["proxy", "internal", "bumail-internal"],
      secrets: ["bumail_key"],
    });
  });
});

describe("the captcha secret (the UI's demo and contact forms)", () => {
  test("deploy/secrets/captcha.secret unless CAPTCHA_SECRET_FILE_HOST moves it", () => {
    expect(captchaSecretPath({})).toBe(
      join(DEPLOY_DIR, "secrets/captcha.secret"),
    );
    expect(captchaSecretPath({ CAPTCHA_SECRET_FILE_HOST: "/srv/k/c" })).toBe(
      "/srv/k/c",
    );
  });

  test("a missing file is refused with the command that makes it, a present one is not", () => {
    expect(captchaSecretProblem({}, () => true)).toBeUndefined();
    expect(captchaSecretProblem({}, () => false)).toContain(
      "umask 077; openssl rand -base64 48 > deploy/secrets/captcha.secret",
    );
    expect(
      captchaSecretProblem(
        { CAPTCHA_SECRET_FILE_HOST: "/srv/k/c" },
        () => false,
      ),
    ).toContain("openssl rand -base64 48 > /srv/k/c");
  });

  test("handed to the image's user like the bumail key, that file only", () => {
    const args = captchaSecretChownArgs(
      { CAPTCHA_SECRET_FILE_HOST: "/srv/k/captcha.secret" },
      "demo-",
    );
    expect(args).toContain("demo-pulsarix-api:local");
    expect(args).toContain("/srv/k:/s");
    expect(args.join(" ")).toContain('chmod 0600 "/s/$1"');
    expect(args.at(-1)).toBe("captcha.secret");
  });
});

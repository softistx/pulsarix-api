import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { composeFiles, DEPLOY_DIR } from "./lib";
import { pushKeysChownArgs, pushKeysExist, pushKeysPath } from "./lib-push";

describe("the Web Push key override", () => {
  test("added only when the key file exists", () => {
    const keys = (path: string) => path.endsWith("vapid.json");
    expect(composeFiles({}, keys)).toEqual([
      "-f",
      join(DEPLOY_DIR, "docker-compose.yaml"),
      "-f",
      join(DEPLOY_DIR, "docker-compose.push.yaml"),
    ]);
    expect(composeFiles({}, () => false)).toHaveLength(2);
    expect(pushKeysExist({}, () => false)).toBe(false);
  });

  test("PUSH_KEYS_FILE moves the host path", () => {
    expect(pushKeysPath({})).toBe(join(DEPLOY_DIR, "secrets/vapid.json"));
    expect(pushKeysPath({ PUSH_KEYS_FILE: "/srv/k/v.json" })).toBe(
      "/srv/k/v.json",
    );
  });

  test("handed to the image's user, that file only", () => {
    const args = pushKeysChownArgs(
      { PUSH_KEYS_FILE: "/srv/k/vapid.json" },
      "demo-",
    );
    expect(args).toContain("demo-pulsarix-api:local");
    expect(args).toContain("/srv/k:/s");
    expect(args.at(-1)).toBe("vapid.json");
  });

  test("gives the keys to the api alone, through a secret file", () => {
    const { services } = Bun.YAML.parse(
      readFileSync(join(DEPLOY_DIR, "docker-compose.push.yaml"), "utf8"),
    ) as { services: Record<string, unknown> };
    expect(services).toEqual({
      api: {
        environment: { VAPID_KEYS_FILE: "/run/secrets/vapid_keys" },
        secrets: ["vapid_keys"],
      },
    });
  });
});

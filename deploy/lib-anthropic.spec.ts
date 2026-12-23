import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { composeFiles, DEPLOY_DIR } from "./lib";
import {
  anthropicKeyChownArgs,
  anthropicKeyExists,
  anthropicKeyPath,
} from "./lib-anthropic";

describe("the Anthropic key override", () => {
  test("added only when the key file exists", () => {
    const key = (path: string) => path.endsWith("anthropic.key");
    expect(composeFiles({}, key)).toEqual([
      "-f",
      join(DEPLOY_DIR, "docker-compose.yaml"),
      "-f",
      join(DEPLOY_DIR, "docker-compose.anthropic.yaml"),
    ]);
    expect(composeFiles({}, () => false)).toHaveLength(2);
    expect(anthropicKeyExists({}, () => false)).toBe(false);
  });

  test("ANTHROPIC_KEY_FILE moves the host path", () => {
    expect(anthropicKeyPath({})).toBe(
      join(DEPLOY_DIR, "secrets/anthropic.key"),
    );
    expect(anthropicKeyPath({ ANTHROPIC_KEY_FILE: "/srv/k/a" })).toBe(
      "/srv/k/a",
    );
  });

  test("handed to the image's user, that file only", () => {
    const args = anthropicKeyChownArgs(
      { ANTHROPIC_KEY_FILE: "/srv/k/anthropic.key" },
      "demo-",
    );
    expect(args).toContain("demo-pulsarix-api:local");
    expect(args).toContain("/srv/k:/s");
    expect(args.at(-1)).toBe("anthropic.key");
  });

  test("gives the key to the api alone, through a secret file", () => {
    const { services } = Bun.YAML.parse(
      readFileSync(join(DEPLOY_DIR, "docker-compose.anthropic.yaml"), "utf8"),
    ) as { services: Record<string, unknown> };
    expect(services).toEqual({
      api: {
        environment: {
          ANTHROPIC_API_KEY_FILE: "/run/secrets/anthropic_key",
        },
        secrets: ["anthropic_key"],
      },
    });
  });
});

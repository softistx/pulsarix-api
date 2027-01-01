import { expect } from "bun:test";
import type { App } from "../src/app";
import { clientHeader } from "../src/http/csrf";
import { call, png } from "./media";

// The organisation's logo as the specs of the three client pages set and ask it.

export const logoBytes = png(48, 48);

const Update = `mutation($input: UpdateOrganisationInput!) {
  updateOrganisation(input: $input) { logoKey }
}`;

export async function giveLogo(
  kit: {
    app: App;
    client: (
      token: string,
      scope: { organisation: string },
    ) => {
      call: <T>(
        query: string,
        variables: Record<string, unknown>,
      ) => Promise<T>;
    };
  },
  token: string,
  organisation: string,
) {
  const response = await call(kit.app, "/media/logos", {
    method: "PUT",
    token,
    organisation,
    headers: { "content-type": "image/png" },
    body: logoBytes,
  });
  expect(response.status).toBe(200);
  const { key } = (await response.json()) as { key: string };
  await kit
    .client(token, { organisation })
    .call(Update, { input: { logoKey: key } });
  return key;
}

// A logo read as the UI server makes it; `init` may break one of its rules.
export const askLogo = (
  app: App,
  page: "link" | "tracking" | "signing",
  secret: string | null,
  init: { method?: string; headers?: Record<string, string> } = {},
) =>
  app.fetch(
    new Request(`https://ui.pulsarix.test/public/${page}/logo`, {
      method: init.method ?? "GET",
      headers: {
        [clientHeader]: "pulsarix-ui",
        ...(secret !== null && { [`x-pulsarix-${page}`]: secret }),
        ...init.headers,
      },
    }),
  );

export async function expectLogo(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/png");
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await response.bytes()).toEqual(logoBytes);
}

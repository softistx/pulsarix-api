import { clientHeader } from "../src/http/csrf";
import type { authApp } from "./auth";

// A form as a person fills it.
export const goodReport = (extra: Record<string, unknown> = {}) => ({
  title: "The save button does nothing",
  description: "I click it and nothing happens.",
  filledInMs: 20_000,
  ...extra,
});

// The public operations a kit's specs send, from the origin of its widget key.
export function publicRequests(
  app: ReturnType<typeof authApp>["app"],
  site: string,
  key: { publicKey: string },
) {
  // A request to /public/graphql as a browser of `origin` makes it.
  const post = (body: unknown, headers: Record<string, string | null> = {}) =>
    app.fetch(
      new Request("https://api.pulsarix.test/public/graphql", {
        method: "POST",
        headers: Object.fromEntries(
          Object.entries({
            "content-type": "application/json",
            origin: site,
            ...headers,
          }).filter((entry): entry is [string, string] => entry[1] !== null),
        ),
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  const op = async (
    id: string,
    variables: Record<string, unknown>,
    headers: Record<string, string | null> = {},
  ) => {
    const response = await post({ id, variables }, headers);
    return {
      response,
      body: (await response.json().catch(() => null)) as {
        data?: Record<string, unknown> | null;
        errors?: { extensions?: Record<string, unknown> }[];
      } | null,
    };
  };
  const submit = (
    input: Record<string, unknown> = goodReport(),
    headers: Record<string, string | null> = {},
    publicKey = key.publicKey,
  ) => op("submitClientReport", { publicKey, input }, headers);
  const config = (
    headers: Record<string, string | null> = {},
    publicKey = key.publicKey,
  ) => op("widgetConfig", { publicKey }, headers);
  // The tracking page's read, as the UI server makes it (no Origin).
  const track = (token: string) =>
    op(
      "clientReportStatus",
      { token },
      { origin: null, [clientHeader]: "pulsarix-ui" },
    );
  return { post, op, submit, config, track };
}

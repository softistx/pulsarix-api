import { describe, expect, test } from "bun:test";
import { GraphQLError } from "graphql";
import { clientHeader } from "../../http/csrf";
import { answerOf, asStatus, guardUiServer, respond } from "./public-answer";

describe("public answers", () => {
  test("a refusal keeps its status, a bug is masked and logged", () => {
    const logged: unknown[] = [];
    const log = (message: string) => logged.push(message);
    const refusal = new GraphQLError("no", {
      extensions: { code: "x.errors.no", http: { status: 410 } },
    });
    expect(answerOf(refusal, log).status).toBe(410);
    expect(logged).toEqual([]);
    const bug = new GraphQLError("boom", { originalError: new Error("boom") });
    expect(answerOf(bug, log)).toMatchObject({
      status: 500,
      body: { message: "Internal error" },
    });
    expect(logged).toEqual(["public request failed"]);
  });

  test("an unknown status is a 400 and a bodyless answer has no type", () => {
    expect(asStatus(418)).toBe(400);
    expect(respond(204).headers.get("content-type")).toBeNull();
  });

  test("the UI server only: no Origin, and the client header", () => {
    const refused = () => new GraphQLError("origin");
    const request = (headers: Record<string, string>) =>
      new Request("https://api.example.com/x", { headers });
    expect(() =>
      guardUiServer(request({ origin: "https://a.example.com" }), refused),
    ).toThrow("origin");
    expect(() => guardUiServer(request({}), refused)).toThrow();
    expect(() =>
      guardUiServer(request({ [clientHeader]: "pulsarix-ui" }), refused),
    ).not.toThrow();
  });
});

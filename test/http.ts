import { DEFAULT_HEADER as organisationHeader } from "@softistx/alxia-tenancy";
import { clientHeader } from "../src/http/csrf";
import type { AuthApp } from "./auth";

export interface GraphQLFailure {
  message: string;
  extensions?: {
    code?: string;
    params?: Record<string, unknown>;
    field?: string;
    fields?: { path: string; code: string }[];
    http?: { status: number };
  };
}

// The id of the first project a spec created in each organisation. A
// mutation that declares `$projectId: ID!` and is called without one is sent
// this project's id, so the specs that work in one project do not repeat it on
// every call; a call that names a project (a second one, or null to see the
// refusal) is left as is. The map is module-global and depends on the order
// calls run in, so never use `test.concurrent` on one organisation. A spec
// that proves a refusal for a variable truly left out passes
// `{ fillProject: false }`.
const firstProjects = new Map<string, string>();

// A GraphQL client over the real app and a real HTTP-shaped request (headers,
// body, JSON answer), with raw operation strings: a flow spec reads like what a
// front end sends. `call` returns the data and throws the errors; `attempt`
// returns both, for a refusal.
export function http(
  kit: Pick<AuthApp, "app">,
  token: string | null,
  options: {
    organisation?: string;
    language?: string;
    // false: never fill in `projectId` (default true).
    fillProject?: boolean;
    headers?: Record<string, string>;
  } = {},
) {
  const attempt = async <T = Record<string, never>>(
    query: string,
    variables?: Record<string, unknown>,
  ) => {
    const scope = options.organisation ?? "";
    const firstProject = firstProjects.get(scope);
    const wanted =
      options.fillProject !== false &&
      variables?.["projectId"] === undefined &&
      firstProject &&
      /mutation\b[^{]*\$projectId: ID!/.test(query)
        ? { ...variables, projectId: firstProject }
        : variables;
    const response = await kit.app.fetch(
      new Request("https://ui.pulsarix.test/graphql", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [clientHeader]: "spec",
          ...(token && { authorization: `Bearer ${token}` }),
          ...(options.organisation && {
            [organisationHeader]: options.organisation,
          }),
          ...(options.language && { "accept-language": options.language }),
          ...options.headers,
        },
        body: JSON.stringify({ query, variables: wanted }),
      }),
    );
    const answer = (await response.json()) as {
      data?: T | null;
      errors?: GraphQLFailure[];
    };
    const created = (answer.data as { createProject?: { id?: string } } | null)
      ?.createProject?.id;
    if (created && !firstProjects.has(scope)) firstProjects.set(scope, created);
    return answer;
  };
  const call = async <T = Record<string, never>>(
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> => {
    const answer = await attempt<T>(query, variables);
    if (answer.errors) throw new Error(JSON.stringify(answer.errors));
    return answer.data as T;
  };
  return { attempt, call };
}

export type Http = ReturnType<typeof http>;

// The `extensions.code` of a GraphQL response's first error.
export const codeOf = (result: {
  errors?: readonly { extensions?: { code?: string } }[];
}) => result.errors?.[0]?.extensions?.code;

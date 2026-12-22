import { describe, expect, test } from "bun:test";
import { buildSchema, GraphQLObjectType } from "graphql";
import { publicSDL } from "./public-form.typedefs";

// What a reporter may learn of the member who handles their request: a first
// name and a picture, nothing that identifies the person further.
describe("the public schema and the handler", () => {
  const schema = buildSchema(
    `${publicSDL}\nscalar JSON\n`.replace(/^\s*schema\s*{[^}]*}/m, ""),
    // `@listSize` is declared by the running schema only.
    { assumeValidSDL: true },
  );
  const fieldsOf = (name: string) =>
    Object.keys((schema.getType(name) as GraphQLObjectType).getFields());

  test("PublicHandler holds a name, a picture and a flag only", () => {
    expect(fieldsOf("PublicHandler").sort()).toEqual([
      "avatarUrl",
      "isOrganisation",
      "name",
    ]);
  });

  test("a system event holds no account id, family name or e-mail", () => {
    expect(fieldsOf("RequestEvent").sort()).toEqual([
      "at",
      "handler",
      "id",
      "kind",
      "reason",
      "state",
    ]);
  });

  test("no type reachable by the reporter names a family name, an account or an assignee", () => {
    const names = Object.values(schema.getTypeMap())
      .filter((type) => type instanceof GraphQLObjectType)
      .filter((type) => !type.name.startsWith("__"))
      .flatMap((type) => Object.keys((type as GraphQLObjectType).getFields()));
    for (const forbidden of [
      "familyName",
      "givenName",
      "assigneeId",
      "accountId",
    ]) {
      expect(names).not.toContain(forbidden);
    }
  });

  test("no field or argument names an account, and no description points at the account media route", () => {
    const names = Object.values(schema.getTypeMap())
      .filter((type) => type instanceof GraphQLObjectType)
      .filter((type) => !type.name.startsWith("__"))
      .flatMap((type) =>
        Object.values((type as GraphQLObjectType).getFields()).flatMap(
          (field) => [field.name, ...field.args.map((arg) => arg.name)],
        ),
      );
    expect(
      names.filter((name) => /account|member|assignee/i.test(name)),
    ).toEqual([]);
    expect(publicSDL).not.toContain("/media/accounts");
  });
});

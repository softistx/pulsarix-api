import { describe, expect, test } from "bun:test";
import {
  customerIssues,
  customerKey,
  customerOf,
  distinctCustomers,
  MAX_CUSTOMER_ID,
  MAX_CUSTOMER_NAME,
} from "./customer.rules";

describe("a customer", () => {
  test("is stored without outer spaces, with no id when blank", () => {
    expect(customerOf({ id: "  ", name: "  Acme " })).toEqual({
      id: null,
      name: "Acme",
    });
  });

  test("needs a name and keeps both fields short", () => {
    const codes = (input: { id?: string; name: string }) =>
      customerIssues("customer", input).map((issue) => issue.path);
    expect(codes({ name: "Acme" })).toEqual([]);
    expect(codes({ name: "   " })).toEqual(["customer.name"]);
    expect(codes({ name: "a".repeat(MAX_CUSTOMER_NAME + 1) })).toEqual([
      "customer.name",
    ]);
    expect(codes({ name: "a", id: "i".repeat(MAX_CUSTOMER_ID + 1) })).toEqual([
      "customer.id",
    ]);
  });

  test("is the same by id, else by name without case or accents", () => {
    const key = (id: string | null, name: string) => customerKey({ id, name });
    expect(key("1", "Acme")).toBe(key("1", "Renamed"));
    expect(key(null, " Société ÉTOILE ")).toBe(key(null, "societe etoile"));
    expect(key(null, "Acme")).not.toBe(key("1", "Acme"));
  });

  test("is listed once, by name", () => {
    expect(
      distinctCustomers([
        { id: null, name: "Zeta" },
        { id: null, name: "Alpha" },
        { id: null, name: "ALPHA" },
      ]).map((customer) => customer.name),
    ).toEqual(["Alpha", "Zeta"]);
  });
});

import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { distinctFormIds } from "./key-forms.rules";

describe("distinctFormIds", () => {
  const [one, two] = [new ObjectId(), new ObjectId()];

  test("keeps the order given", () => {
    expect(distinctFormIds([String(two), String(one)])).toEqual([two, one]);
    expect(distinctFormIds([])).toEqual([]);
  });

  test("refuses a malformed id, and one given twice in any case", () => {
    const refused = (ids: string[]) => () => distinctFormIds(ids);
    expect(refused([String(one), "nope"])).toThrow();
    expect(refused([String(one), String(one).toUpperCase()])).toThrow();
  });
});

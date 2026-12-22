import { describe, expect, test } from "bun:test";
import { computeOperationCost } from "@softistx/graxia";
import { parse } from "graphql";
import { schema } from "@/http/schema";
import { FormAnswers } from "~/form-sending";

describe("what reading a request's form costs", () => {
  test("the whole of it stays under the limit", () => {
    const total = computeOperationCost({
      schema,
      document: parse(FormAnswers),
    });
    expect(total).toBeLessThanOrEqual(5_000);
  });
});

import { describe, expect, test } from "bun:test";
import type { RequestAnswer, RequestForm } from "../models";
import { reporterAnswers } from "./request-answers.utils";

const entry = (patch: Partial<RequestAnswer>) =>
  ({
    fieldId: "a",
    hidden: false,
    fromHost: false,
    date: null,
    options: [],
    ...patch,
  }) as RequestAnswer;

describe("the answers a reporter reads", () => {
  test("leave out a hidden value of the host, and flags", () => {
    const form = {
      answers: [
        entry({ options: [{ id: "1", label: "Red" }] }),
        entry({ fieldId: "b", hidden: true, fromHost: true }),
        entry({ fieldId: "c", fromHost: true, date: new Date(0) }),
      ],
    } as RequestForm;
    const read = reporterAnswers({ form });
    expect(read.map((a) => a.fieldId)).toEqual(["a", "c"]);
    expect(read[0]?.options).toEqual(["Red"]);
    expect(read[1]?.date).toBe("1970-01-01T00:00:00.000Z");
    expect(read[1]).not.toHaveProperty("fromHost");
  });

  test("are none without a form", () => {
    expect(reporterAnswers({ form: null })).toEqual([]);
  });
});

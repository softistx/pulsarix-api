import { invalid } from "../../../core/shared/errors";
import { MAX_MESSAGE } from "../models";
import { stripControl } from "../utils/text.utils";

// What a reporter writes in a message: plain text, control characters out.
export function messageBody(given: string): string {
  const body = stripControl(given).trim();
  if (body.length === 0) {
    throw invalid([{ path: "body", code: "validation.errors.required" }]);
  }
  if (body.length > MAX_MESSAGE) {
    throw invalid([
      {
        path: "body",
        code: "validation.errors.too-long",
        params: { max: MAX_MESSAGE },
      },
    ]);
  }
  return body;
}

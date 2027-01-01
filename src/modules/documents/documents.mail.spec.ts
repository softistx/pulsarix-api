import { describe, expect, test } from "bun:test";
import { signingMail } from "./documents.mail";

const mail = {
  language: "en",
  kind: "invitation" as const,
  organisationName: "Example & Co",
  documentName: "Consent form",
  signerName: "Alex <script>",
  link: "https://app.example.com/s/token",
  expiresAt: new Date("2026-03-31T10:00:00.000Z"),
};

describe("signingMail", () => {
  test("carries the link, the names and the end date", () => {
    const sent = signingMail(mail);
    expect(sent.subject).toBe("Example & Co: Consent form to sign");
    expect(sent.text).toContain("https://app.example.com/s/token");
    expect(sent.text).toContain("March 31, 2026");
    expect(sent.html).toContain("Alex &lt;script&gt;");
    expect(sent.html).not.toContain("<script>");
  });

  test("speaks the signer's language and says it is a reminder", () => {
    const sent = signingMail({ ...mail, language: "fr", kind: "reminder" });
    expect(sent.subject).toBe("Rappel : Consent form à signer");
    expect(sent.text).toContain("31 mars 2026");
  });

  test("keeps a typed name on one line, never a link", () => {
    const sent = signingMail({
      ...mail,
      documentName: "See\nhttps://evil.example.com",
    });
    expect(sent.subject).not.toContain("\n");
    expect(sent.subject).not.toContain("https://");
  });

  test("keeps the message's lines, escaped and without links", () => {
    const sent = signingMail({
      ...mail,
      message: "Hi <a>\nsee https://evil.example.com\u202e\u0000",
    });
    expect(sent.text).toContain("Hi <a>\nsee https[:]//evil[.]example[.]com ");
    expect(sent.html).toContain(
      "<blockquote>Hi &lt;a&gt;<br>see https[:]//evil[.]example[.]com </blockquote>",
    );
    expect(sent.subject).not.toContain("evil");
  });

  test("leaves the message out of a reminder", () => {
    const sent = signingMail({ ...mail, kind: "reminder", message: "Hi" });
    expect(sent.html).not.toContain("blockquote");
    expect(sent.text).not.toContain("\n\nHi\n\n");
  });
});

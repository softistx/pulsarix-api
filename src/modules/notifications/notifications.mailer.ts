import type { Address, Mailer as AppMailer } from "@softistx/mail";
import type { Mailer } from "@softistx/notify";

// The application's mailer as the notice centre sends through it.
export const noticeMailer = (mailer: AppMailer, from: Address): Mailer => ({
  async send({ to, subject, text, html, idempotencyKey }) {
    await mailer.send({
      from,
      to,
      subject,
      text,
      html,
      ...(idempotencyKey && { idempotencyKey }),
    });
  },
});

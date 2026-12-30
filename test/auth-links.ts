import type { MemoryMailer } from "@softistx/mail";
import type { AuthApp } from "./auth";

export const uiOrigin = "https://ui.pulsarix.test";

export type LinkKind =
  | "resetPassword"
  | "magicLink"
  | "invitation"
  | "operatorInvitation"
  | "verifyEmail";

const paths: Record<LinkKind, string> = {
  resetPassword: "/auth/reset-password",
  magicLink: "/auth/magic-link",
  invitation: "/invitations/accept",
  operatorInvitation: "/platform/invitation",
  verifyEmail: "/auth/verify-email",
};

export interface SentLink {
  kind: LinkKind;
  to: string;
  subject: string;
  link: string;
  token: string;
}

const addressOf = (to: unknown): string[] =>
  [to]
    .flat()
    .map((a) =>
      typeof a === "string" ? a : (a as { address: string }).address,
    );

// The links in a memory mailer's outbox, oldest first: each mail whose text
// holds a link of ours, with its kind (by path), recipient and token.
export function linksIn(mailer: MemoryMailer): SentLink[] {
  return mailer.sent.flatMap((mail) =>
    (Object.keys(paths) as LinkKind[]).flatMap((kind) => {
      const found = mail.text.match(
        new RegExp(`(${uiOrigin}${paths[kind]}\\?token=(\\S+))`),
      );
      return found?.[1] && found[2]
        ? addressOf(mail.to).map((to) => ({
            kind,
            to,
            subject: mail.subject,
            link: found[1] as string,
            token: decodeURIComponent(found[2] as string),
          }))
        : [];
    }),
  );
}

// The token of the last link of `kind` sent to `to`.
export function tokenSent(
  kit: Pick<AuthApp, "sent">,
  to: string,
  kind: LinkKind,
) {
  const link = kit.sent.findLast(
    (sent) => sent.to === to && sent.kind === kind,
  );
  if (!link) throw new Error(`no ${kind} link sent to ${to}`);
  return link.token;
}

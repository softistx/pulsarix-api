import type { WidgetKeyDocument } from "../models";

// A form's public link as the team reads it.
export const formPublicLinkOf = (link: WidgetKeyDocument) => ({
  key: link.publicKey,
  active: link.active,
  createdAt: link.createdAt,
  lastUsedAt: link.lastUsedAt ?? null,
});
export type FormPublicLinkView = ReturnType<typeof formPublicLinkOf>;

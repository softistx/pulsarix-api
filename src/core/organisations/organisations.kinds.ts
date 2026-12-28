import { defineMediaKind } from "@softistx/alxia-media";

export const LOGO_KIND = "logos";
export const LOGO_MAX_BYTES = 1024 * 1024;
export const logoTypes = ["image/png", "image/jpeg", "image/webp"] as const;

// What the guard of organisations.routes.ts adds to a logo request: the
// organisation whose folder the file is in.
export interface LogoAccess {
  logo: { organisationId: string };
}

export const logoKind = defineMediaKind<LogoAccess>({
  name: LOGO_KIND,
  accept: logoTypes,
  maxBytes: LOGO_MAX_BYTES,
  // The guard has already refused whoever may not write (the organisation's
  // managers) or read (its members).
  authorizeWrite: () => true,
  authorizeRead: () => true,
});

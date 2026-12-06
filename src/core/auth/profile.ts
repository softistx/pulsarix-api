import type { Locale } from "../../i18n/locale";

// The profile Clavix keeps of a user and this API copies onto the account:
// names, the language tag and the picture's URL. The URL never leaves the
// server (`GET /media/avatar` streams the bytes), so the browser talks to the
// API's own origin only.
export interface Profile {
  name?: string;
  givenName?: string | null;
  familyName?: string | null;
  // The Clavix profile's BCP 47 tag (`fr-CA`), as the user set it there.
  profileLocale?: string | null;
  picture?: string | null;
}

const text = (value: unknown, max: number) => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" || trimmed.length > max ? undefined : trimmed;
};

// An absolute https URL (http only for a local Clavix), or nothing.
export function pictureUrlOf(value: unknown) {
  const raw = text(value, 2048);
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return url.protocol === "https:" || (url.protocol === "http:" && local)
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

// What the token's claims say (`given_name`, `family_name`, `locale`,
// `picture`): only the claims that are present and well formed. An absent
// claim says nothing, it never clears a field.
export function profileOfClaims(claims: Record<string, unknown>): Profile {
  const given = text(claims["given_name"], 200);
  const family = text(claims["family_name"], 200);
  const locale = text(claims["locale"], 35);
  const picture = pictureUrlOf(claims["picture"]);
  return {
    ...(given && { givenName: given }),
    ...(family && { familyName: family }),
    ...(locale && { profileLocale: locale }),
    ...(picture && { picture }),
  };
}

// What a machine read of the user says: a `null` field is a cleared one.
export function profileOfUser(user: {
  givenName: string | null;
  familyName: string | null;
  locale: string | null;
  picture: string | null;
}): Profile {
  return {
    givenName: text(user.givenName, 200) ?? null,
    familyName: text(user.familyName, 200) ?? null,
    profileLocale: text(user.locale, 35) ?? null,
    picture: pictureUrlOf(user.picture) ?? null,
  };
}

// The app's language of a profile tag (`fr-CA` is `fr`), or undefined when the
// app has no such language.
export function languageOf(tag: string | null | undefined): Locale | undefined {
  const primary = tag?.split("-")[0]?.toLowerCase();
  return primary === "en" || primary === "fr" ? primary : undefined;
}

// The fields of `next` that differ from the account's: the patch to write,
// empty when the account is current.
export function profilePatch(
  current: {
    [K in keyof Profile]?: Profile[K] | undefined;
  } & { locale?: Locale | undefined },
  next: Profile,
  { language }: { language: boolean },
) {
  const patch: Profile & { locale?: Locale } = {};
  for (const key of [
    "givenName",
    "familyName",
    "profileLocale",
    "picture",
  ] as const) {
    if (next[key] !== undefined && (current[key] ?? null) !== next[key]) {
      patch[key] = next[key];
    }
  }
  if (next.name && next.name !== (current as { name?: string }).name) {
    patch.name = next.name;
  }
  // The language the account chose in the app stays; a profile language only
  // fills an empty one, or follows a change made at Clavix (`language`).
  const mapped = languageOf(next.profileLocale);
  if (mapped && mapped !== current.locale && (language || !current.locale)) {
    patch.locale = mapped;
  }
  return patch;
}

// The profile Clavix keeps of a user, as this API reads it live (never stored):
// names, the language tag and the picture's URL. The URL never leaves the
// server (`GET /media/accounts/:id/picture` streams the bytes), so the browser talks to the
// API's own origin only.
export interface LiveProfile {
  name: string | null;
  givenName: string | null;
  familyName: string | null;
  // The Clavix profile's BCP 47 tag (`fr-CA`), as the user set it there.
  locale: string | null;
  picture: string | null;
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

// What a machine read of the user says; a malformed field reads as unset.
export function liveProfileOf(user: {
  name?: string | null;
  givenName: string | null;
  familyName: string | null;
  locale: string | null;
  picture: string | null;
}): LiveProfile {
  return {
    name: text(user.name, 200) ?? null,
    givenName: text(user.givenName, 200) ?? null,
    familyName: text(user.familyName, 200) ?? null,
    locale: text(user.locale, 35) ?? null,
    picture: pictureUrlOf(user.picture) ?? null,
  };
}

// The `v` of the picture's route: a 32-bit hash of its address, digits only
// (the route accepts at most ten), so a new picture busts the browser's cache.
export const pictureVersionOf = (picture: string | null | undefined) =>
  picture ? String(Bun.hash.crc32(picture)) : null;

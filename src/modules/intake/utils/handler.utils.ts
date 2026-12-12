import { pictureVersionOf } from "@softistx/alxia-clavix/picture";
import type { LiveProfile } from "../../../core/auth/profile";

// What a reporter may know of the member who handles their request: the first
// name and the picture, never the family name or the e-mail.

// The first name of a profile: its given name, else the first word of its
// display name; null when it has neither.
export function firstNameOf(profile: LiveProfile): string | null {
  const given = profile.givenName?.trim();
  if (given) return given;
  return profile.name?.trim().split(/\s+/)[0] || null;
}

// The picture of the member handling a request, on the request's own public
// route (the route resolves the current handler itself, so no account id is in
// the URL); the version in the query busts the cache when the picture changes.
// Null without a picture.
export function avatarPathOf(
  requestId: string,
  profile: LiveProfile,
): string | null {
  const version = pictureVersionOf(profile.picture);
  return version
    ? `/public/requests/${encodeURIComponent(requestId)}/handler-avatar?v=${encodeURIComponent(version)}`
    : null;
}

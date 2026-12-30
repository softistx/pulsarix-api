# Sign-in through Clavix

pulsarix-api no longer signs users in itself: the identity provider is Clavix. The API verifies
Clavix's access tokens; janus stays for the accounts and the organisation memberships.

## What the API reads

- `/graphql`, `/media` and `/media/*` read the viewer from a DPoP-bound Clavix access token
  (`src/config/clavix.ts`, `@softistx/alxia-clavix`). `/public/*` (the widget's anonymous surface)
  and `/webhooks/*` never do.
- `sub` is the janus user id. The account is read from it; a deactivated account is refused (401).
- An account made at Clavix (sign-up is on) has no janus account yet. It is made on its first
  request, from a machine read of the Clavix account, with the `sub` as its id (a UUIDv7).
- There is no janus session behind a Clavix viewer: `sessionId` and `sessionExpiresAt` are null.
  What needs a janus session (password change, e-mail proof, step-up, second-factor enrolment)
  answers 403 `auth.errors.forbidden`, never `step-up-required`. Those happen at Clavix.
- `authenticatedAt` is the token's `auth_time`: the step-up freshness checks read it.
- `hasSecondFactor` comes only from the token's `amr` (`mfa`, `otp`, `hwk`, `swk`, `passkey`): the
  janus TOTP secrets are not carried to Clavix. `Viewer.secondFactorToRenew` is true when janus
  holds a second factor the token does not prove (the UI tells the user to enrol at Clavix).
- Clavix access tokens carry no e-mail claim. The account's address is the Clavix one (`remote.email`,
  case-folded, read at first sight), and `emailVerified` is the janus flag, turned on from the
  machine read's `emailVerified` only when Clavix's address equals the janus one (an unverified
  account is re-read at most once a minute; a Clavix outage leaves it unverified, never a 503).
  When that re-read finds another, verified address, the account takes it. A verified account is
  not re-read: a changed address reaches it through `user.emailChanged` (below).
- The live stream re-checks the token every 30 s (`streamViewer`); a revoked sign-in ends it.

## Invitations

`acceptInvitation(token)` needs a signed-in viewer whose verified e-mail is the invitation's
(case-insensitive); it grants the invitation's role. A new invitee signs up at Clavix first.
`AcceptInvitationPayload.signIn` is deprecated and always null.

## Webhook

`POST /webhooks/clavix` (Standard Webhooks, signed) exists once `CLAVIX_WEBHOOK_SECRET_FILE` is
set; the UI host forwards that path to the API (Traefik). `user.disabled` and `user.deleted`
deactivate the local account, `user.enabled` reactivates it. A deleted user's data is never erased
by an event. `user.profileUpdated`, `user.avatarChanged` and `user.avatarRemoved` only drop the
cached profile.

`user.emailChanged` carries no address: the account is read with the machine client, and takes the
new address once Clavix says it is verified, so an invitation sent to it can be accepted. An
address held by another account is left to it (a warning with the `sub`, never the address); a
Clavix outage answers 500, so Clavix sends the event again. The Clavix webhook endpoint must be
subscribed to the event: a verified account follows no other way.

## Environment

| Variable                                                 | Role                                                                                     |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `CLAVIX_ISSUER`, `CLAVIX_AUDIENCE`, `CLAVIX_API_ORIGIN`  | required: the tenant, the resource audience (trailing slash) and the API's public origin |
| `CLAVIX_SCOPE`                                           | the API scope (`pulsarix:api`)                                                           |
| `CLAVIX_WEBHOOK_SECRET_FILE`                             | the webhook's `whsec_` secret, by file path                                              |
| `CLAVIX_MACHINE_CLIENT_ID`, `CLAVIX_MACHINE_SECRET_FILE` | the machine client that reads an account at its first sign-in                            |

A bad environment stops the boot, naming each variable (never a value). Secrets are files, never
values (`deploy/docker-compose.yaml` mounts them under `/run/secrets`).

### Machine scope

The machine client holds `clavix:users.read` and `clavix:users` at Clavix (clavix-api#655 narrows the grant
to `clavix:users.read`; the API never uses the write scope). The API requests only
`clavix:users.read` (least privilege), enough for reading one account by id. The library's default
is `clavix:users`, and its scope is not an environment variable: `src/config/clavix.ts` passes
`CLAVIX_USERS_READ_SCOPE`. The machine token's audience is `https://<tenant issuer host>/machine/graphql`.

## Specs

`test/setup.ts` sets dummy `CLAVIX_*` values (no network). Specs sign in with janus sessions
through `resolveViewer: janusViewer(auth)` (`test/auth.ts`); production accepts only Clavix tokens.

## Readiness

A Clavix key outage is not part of `/ready` (it would restart a healthy container): it answers
401/503 per request.

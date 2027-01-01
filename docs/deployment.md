# Deployment

The staging stack of pulsarix-api, after operix-api's `deploy/`. Everything lives in `deploy/`
plus the `Dockerfile` at the root. Images are built on the host from the checkouts (no
registry).

## What runs

| Service               | Image                        | Role                                                                                                                                                                          |
| --------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mongo`               | `mongo:8.0`                  | one-node replica set, auth on (keyfile from `MONGO_KEYFILE`)                                                                                                                  |
| `mongo-init`          | `mongo:8.0`                  | one-shot: the app user, and the backup user when `MONGO_BACKUP_PASSWORD` is set (re-applied on every `up`)                                                                    |
| `redis`               | `redis:7.4`                  | password, append-only. **Required**: rate limits, the notification delivery and report-files retention queues, live events; the public intake endpoint answers 503 without it |
| `minio`, `minio-init` | Chainguard, pinned by digest | attachments bucket and the API's own limited user                                                                                                                             |
| `backup`              | `deploy/backup/Dockerfile`   | profile `backup`, started with `--backup` or `BACKUP_ENABLED=true`: nightly `mongodump --oplog`; offsite copy and media mirror when a bucket is set                           |
| `api`                 | root `Dockerfile`            | the GraphQL API, port 3000, on the stack network and on `proxy`                                                                                                               |
| `ui`                  | `../../pulsarix-ui`          | profile `ui`, started with `--ui`;                                serves the widget's `dist` (see "The widget bundle")                                                        |

No service publishes a port. Two networks: `internal`, private to the stack, holds every service;
the external `proxy` network (nxgt-docker creates it) holds only `api` and `ui` as well, so Traefik
reaches them by container name. `mongo`, `redis`, `minio` and `backup` (when enabled) are on `internal` only:
another stack on `proxy` cannot reach them. This isolates the data services from the parc's other
stacks, not from the API itself, and `api` stays reachable by any container on `proxy`. In
development (`docker-compose.yml`) the published ports are bound to `127.0.0.1`.

## Routing and the client address

One public hostname, `UI_HOSTNAME` (`pulsarix.softistx.com`). Traffic comes visitor, Cloudflare
(tunnel), cloudflared, Traefik, app. The proxied `*.softistx.com` wildcard already covers the
name: **never add a DNS record**. The API's router takes `Host(UI_HOSTNAME) && (PathPrefix(/public/) || Path(/webhooks/clavix))`
(the widget's intake endpoint, priority 100); the UI's router takes the rest. While
the UI restarts, a priority 1 router answers `/widget/*` with a `no-store` 404, so Cloudflare never caches it. `/graphql` has no
router: the UI's server calls it by container name.

`TRUSTED_PROXIES=172.16.0.0/12` (the docker range) makes the API read the client address from
`X-Forwarded-For` past Traefik only. It drives the intake rate limits, the anti-abuse checks and
the auth audit, and is required in production (the API refuses to start without it, so the
per-address limits never key on the UI container's address). A range or addresses only: a hop count stops the API at startup. Never the
`cloudflare` keyword, `X-Real-Ip` or `CF-Connecting-IP`.

`API_PROXY_SECRET` (required: `openssl rand -hex 32`, at least 32 characters) is set on both the
`ui` and the `api` service from the same variable. The UI sends it as `x-pulsarix-proxy-secret`.
For `/graphql` (and the media routes) the API honours the forwarded client address only on a
request that carries it (constant-time compare); any other request gets the connection's address.
`/public/` is exempt: the widget's browsers call it through Traefik, which cannot add the secret,
so it keeps `TRUSTED_PROXIES` alone, or every visitor would share Traefik's address and one rate
limit. Unset in development, only `TRUSTED_PROXIES` decides.

`INTAKE_TICKET_SECRET` (optional, at least 32 characters) signs the widget's upload tickets. Unset,
the key is derived from `API_PROXY_SECRET`, so a deployment needs nothing more; set it to rotate
tickets apart from the proxy secret (tickets last 15 minutes, so a rotation costs at most the files
in flight). The widget's `PUT /public/media/report-files/<slot>` goes through Traefik like the
rest of `/public/`. The unsubscribe links of the reporters' e-mails derive from the same secret:
rotating it also voids the links already sent.
The report-file reads (`GET /media/report-files/...`, `GET /public/tracking/files/...`) and the client pages' logos (`GET /public/{link,tracking,signing}/logo`) are for the UI server only: do not route them from the public proxy.

Exception: `GET /public/report-files/<ticket>` (the signed 10-minute link `ClientReportFile.downloadUrl` returns) is public by design and must be routed to the API on the public host, like the rest of `/public/`.

## Queues

The Redis queues (`src/config/queues.ts`) are worked by the API process; the schedules fire only
while a worker runs, and every job is safe to repeat. The intake ones: `intake-retention` (nightly
03:30 UTC, erases the e-mail of reports settled 90 days ago), `intake-files-retention` (every 5
minutes, purges expired file slots and the files of declined or untriaged reports) and
`intake-reporter-mail` (the reporters' e-mails: one delayed job per report, 10 minutes after the
first change, so replies in a window are one mail; at least once, never lost). The mail job needs
`MAIL_FROM` and `UI_ORIGIN`, the latter being the host of the unsubscribe links (the
`List-Unsubscribe` header is sent only when it is https). With one API container only, the live
stream's per-reporter cap is also exact (it counts per process).
The sprints one: `sprint-snapshots` (every 15 minutes, takes the snapshot of the day that just ended
for each active sprint of each organisation whose midnight has passed, if it is not there yet: the
burndown's daily point; a missed run is made up by the next).

## Form translation

When a form draft is saved, or its languages change, one job per form (`form-translations`, a
later save replaces the waiting one) translates the missing and outdated texts in the background.
The texts are translated by Anthropic's API (model `claude-haiku-5-5`,
`src/config/translation.ts`). It is off until the operator gives it a key: without one nothing is
queued or sent, the API says translation is unavailable and everything else works. It also needs
Redis (`REDIS_URL`).

- **Turn it on**: write the key to `deploy/secrets/anthropic.key` (ignored by git;
  `ANTHROPIC_KEY_FILE` in `deploy/.env` moves it), from a prompt and by rename, then redeploy:

  ```sh
  (umask 077; read -rs -p 'Anthropic key: ' k && printf '%s' "$k" > deploy/secrets/anthropic.key.new && mv -f deploy/secrets/anthropic.key.new deploy/secrets/anthropic.key; unset k)
  ```

  The deploy then adds `docker-compose.anthropic.yaml`: it hands the file to the image's `bun`
  user (mode 0600), mounts it read-only in the api container and sets `ANTHROPIC_API_KEY_FILE`.
  A key that does not start with `sk-ant-` stops the API at start-up; the key is never logged.
  Running the API without the deploy script, set `ANTHROPIC_API_KEY_FILE` yourself.
- **Turn it off**: remove the file and redeploy.

`TRANSLATION_MONTHLY_TOKEN_CAP` (in `deploy/.env`, default 1000000) caps the tokens of one
organisation per UTC month; 0 sends nothing. Once reached, nothing more is sent until the next
month and the state says so (`Form.automaticTranslation`). An organisation's administrators read
its usage (`translationUsage`).

What is sent to the provider is the form's texts to translate, their two languages and the
glossary terms that occur in them (with their imposed translation), nothing else: no
organisation, project, account or reporter data.

## Web Push

Members can have their notifications pushed to their browsers (`subscribePush`). It is off until
the operator gives the API a VAPID key pair: without one `subscribePush` answers
`notifications.errors.push-unavailable` and everything else works.

- **Turn it on**: generate the pair once, on the host, then redeploy:

  ```sh
  bunx push-keys generate --file deploy/secrets/vapid.json --subject mailto:ops@example.com
  ```

  The file is ignored by git; `PUSH_KEYS_FILE` in `deploy/.env` moves it. The deploy then adds
  `docker-compose.push.yaml`: it hands the file to the image's `bun` user (mode 0600), mounts it
  read-only in the api container and sets `VAPID_KEYS_FILE`. A malformed file stops the API at
  start-up; no key is ever logged. Running the API without the deploy script, set
  `VAPID_KEYS_FILE` yourself.
- **Keep it**: each subscription is bound to the key it was made with. To change the pair, rotate
  it (`@softistx/push`, key rotation) rather than replacing the file.
- **Turn it off**: remove the file and redeploy.

Endpoints are accepted only at the browsers' push services (`fcm.googleapis.com`,
`*.push.services.mozilla.com`, `web.push.apple.com`, `*.notify.windows.com`).

Notification mails need `UI_ORIGIN` to be `https`; otherwise they are off (one line at boot).

## The API image

Bun 1.5.0 (the version CI uses), **glibc** (`oven/bun:1.5.0-slim`, Debian), linux x64 and arm64.
The bundle (`dist/server.js`) leaves `@napi-rs/canvas` and `pdfjs-dist` external (the PDF
renderer resolves `pdfjs-dist` at run time for its fonts); the image installs just those two,
at the lockfile's versions, for its own platform. `@softistx/image/pdf` needs its native
Skia binary for the first-page previews of PDF attachments. glibc was chosen because it is the
most exercised build of the binary; the musl builds exist and Alpine is a one-line change, guarded
by the same check.

The check: `src/scripts/pdf-preview-check.ts` renders a tiny PDF through `renderPdfFirstPage`.
The Dockerfile runs it in the final image (`RUN bun --no-install dist/scripts/pdf-preview-check.js`),
so a missing or wrong-libc binary fails `docker build`, not the first upload. A spec runs the same
check on the host.

## The widget bundle

The UI serves the widget at `/widget/v1/*` from `WIDGET_DIST_DIR`; in production without it the
route is 404. The compose file sets `WIDGET_DIST_DIR=/widget` on `ui` and bind-mounts pulsarix-widget's
built `dist` there, read only, from `WIDGET_DIST` (default `../../pulsarix-widget/dist`, relative to
`deploy/`). So the widget is not in the UI image: build it on the host before `up --ui`
(`bun run build` in `pulsarix-widget`), and a new widget build needs no UI rebuild. Deploy a new widget
with `bun deploy/deploy.ts --widget` (`--dry-run` first): it pulls and installs the widget checkout, builds in a
scratch copy, copies the files into the served `dist` in place (loader and manifest last, the previous
bundle kept one deploy) and checks `/widget/v1/loader.js` through the container. Never run `bun run build`
in the checkout by hand on a running stack: it recreates `dist`, the mount goes stale and the app answers
404 (cached by Cloudflare) until `docker restart pulsarix-ui`. A missing
folder fails `up` (the mount never creates it empty). Traefik already sends every path but `/public/`
to the UI, so no router changes.

### Widget releases, rollback and smoke test

A bad widget build would reach every host at once, so the deploy keeps a way back:

- **Releases.** Each `--widget` deploy snapshots its build in `releases/<id>` of the widget checkout,
  beside `dist` (`<id>` is `20261212T101500Z-<bundle hash>`). The last 5 are kept, and the live one is
  never pruned. `dist` is still updated in place, never recreated, so the bind mount stays valid.
- **Smoke test.** After the copy, the deploy fetches the public
  `https://UI_HOSTNAME/widget/v1/loader.js` and the `widget.<hash>.js` bundle it imports, each with a
  unique `?smoke=` query so Cloudflare (which caches a 404) answers from the origin. It expects 200, a
  JavaScript content type, the `PulsarixWidget` marker in the loader and a non-trivial bundle. On
  failure it restores the previous release by itself, drops the failed one, and exits 1 with the reason.
- **Rollback by hand.** `bun deploy/deploy.ts --widget-rollback [<release>]` restores the release
  before the live one, or the named one (its full id or its bundle hash), by copying it into `dist` in
  place, then runs the same smoke test. `--dry-run` shows the target without writing. Run it on the
  host in `pulsarix-api`, e.g. `bun deploy/deploy.ts --widget-rollback`.
  Rolling back twice goes one release further back. A rollback publishes nothing to npm: apps load the
  hosted widget, so they follow `dist` at once (the loader's own short cache aside).

## The widget settings of the UI

The `ui` service reads `PULSARIX_PROJECT_KEY`, `PULSARIX_IDENTITY_SECRET` and `PULSARIX_API_BASE`
(what pulsarix-ui's own widget needs) from `deploy/pulsarix-widget.env`, an optional env file
(`env_file` with `required: false`) beside the compose file. It lives on the host only, mode 0600,
and is listed in `.gitignore`: never create it in git, never put these values in `deploy/.env` or
the compose file. Without it the UI starts with no widget. `provision-widget` (below) makes the
project and its key.

## The demo and contact forms of the UI

The UI's public demo and contact forms are sent by the UI's own server, so the `ui` service gets
what follows (nothing to set for the first four):

| Variable                 | Value                                                                        |
| ------------------------ | ---------------------------------------------------------------------------- |
| `REDIS_URL`              | the api's own (rate limit and captcha replays); `ui` waits for a healthy one |
| `BUMAIL_API_URL`         | the api's own (default `http://bumail-app:8090/graphql`)                     |
| `BUMAIL_API_KEY_FILE`    | the api's key, mounted by the bumail override (see "Mail")                   |
| `MAIL_FROM`              | the api's own                                                                |
| `PULSARIX_CONTACT_EMAIL` | where the forms are mailed, default `contact@softistx.com`                   |
| `CAPTCHA_SECRET_FILE`    | `/run/secrets/pulsarix-captcha-secret`, the captcha signing secret           |

The forms mail through bumail's API whatever `MAIL_TRANSPORT` says, so the bumail key must be in
place. The captcha secret is a file on the host only (`deploy/secrets/` is ignored by git;
`CAPTCHA_SECRET_FILE_HOST` in `deploy/.env` moves it). Make it once, before the first `--ui` deploy:

```sh
mkdir -p deploy/secrets
(umask 077; openssl rand -base64 48 > deploy/secrets/captcha.secret)
```

`deploy.ts --ui` (and its `--dry-run`) refuses to go on without it, and hands it to the image's user
(uid 1000), mode 0600, as it does the bumail key. A deploy without `--ui` does not need it. To rotate
it, write a new file beside it, rename it over the old one and run `docker restart pulsarix-ui`
(a deploy recreates the `ui` only when the bumail key file or its configuration changed).

## Migrations

There is no migration script; the schema is synced in two places, and the data migrations
(`src/core/migrations`) run on every organisation database at boot.

- **Data migrations at every boot.** `src/server.ts` calls `migrateAtBoot`
  (`src/config/migrate-at-boot.ts`) after the core sync and before the API listens:
  `tenancy.migrateTenants`, which syncs then migrates each organisation database under the
  library's lock and records each id in the database's `nxgt_migrations`. Every organisation is
  visited; any failure is logged with its database and the process exits 1, so the container never
  turns healthy over a half-migrated organisation. A new organisation is migrated by `provision`.
  The migrations only grow (AGENTS.md); the first, `2026-11-21-issue-types`, types the issues
  stored before the types (Task, Bug by a "Bug" label, Sub-task by a parent).
  `2026-12-23-notice-history` copies each organisation's notifications into the core
  database's `notifyNotices` (idempotent, delivers nothing, deletes nothing). A row an old
  instance writes after it ran stays out of the centre.

- **The core database at every boot.** `src/server.ts` calls `syncCoreAtBoot`
  (`src/config/core-sync.ts`) before the API listens: `coreMongo.sync()` (the
  organisation registry, locks, invitations) and janus-mongo's `syncMongoAdapter`
  (users, sessions, tokens, relations). So a new janus-mongo validator or index
  reaches production with the next deploy, no step to remember. It is
  idempotent (`collMod` and `createIndexes`; an index is rebuilt only when its
  options changed, nothing else is dropped, no document is touched) and cheap
  (a handful of collections, no loop over organisations). A failure is logged
  (`core database sync failed, not starting`) and the process exits 1, so the
  container never turns healthy on a stale schema. The log line
  `core database validators and indexes synced` confirms it.
- **Each organisation database on first use.** Each organisation has its own
  database, created at runtime, so the boot sync cannot cover them. The API runs
  with `MONGO_AUTO_SYNC=true` (declared in `src/config/env.ts`: `1`, `true`,
  `yes` or `on`; off in production when unset; the compose file sets it):
  validators and indexes are created on first use. For that the app user holds
  `readWriteAnyDatabase` and `dbAdminAnyDatabase` (the backup user holds `backup`
  only). `tenancy.sync()` is not called at boot; `migrateAtBoot` visits every organisation
  database anyway (it syncs each one before migrating it). A collection option MongoDB
  cannot change in place makes the boot sync throw: the API then exits 1 until it is fixed by hand.
  The dashboard query adds two `issues` indexes (`issues_projectIdStatusIdPriorityDue`,
  `issues_assigneeIdStatusId`): each organisation builds them on its first request after the
  deploy, no step to run.

## Deploying the UI without downtime

The stack has one `ui` container, so replacing it in place leaves Traefik with no backend until the
new one is healthy. With `--ui`, and a UI container already running, `deploy.ts` therefore:

1. brings the API and its dependencies up first, and checks the API's bumail key mount;
2. starts `pulsarix-ui-standby` (`compose run -d --no-deps`, with the stack's prefix): the new image
   with the service's labels, networks, limits and healthcheck, so Traefik adds it as a second server
   of the UI's service once healthy. If it exits, is unhealthy or is not healthy within `--timeout`,
   its last log lines are printed, it is removed and the deploy fails with the old UI still serving;
3. drains the regular UI (below), recreates it (`up --force-recreate --no-deps ui`, even when
   nothing changed, since `up --wait` fails on an unhealthy container it leaves in place), runs the
   full `up`, then checks its bumail key mount;
4. once the regular UI is healthy, drains the standby and removes it. When a later step fails and the regular UI is
   not healthy, the standby is **kept**, since it is the one serving: fix the cause and deploy again
   with `--ui` (that run reuses it, then removes it). `up --remove-orphans` leaves a running standby
   alone.

With no UI running (the first deploy) none of this happens.

**Draining.** Traefik drops a stopped container only once it has handled the docker event, and a
request sent to it meanwhile hangs until the dial timeout: seconds on a quiet host, far longer on a
loaded one. So a UI container leaves the rotation while it still answers: the `ui` healthcheck fails
when `/tmp/pulsarix-draining` exists, `deploy.ts` creates it, waits for docker to report the
container `unhealthy` and 3 s more for Traefik, and only then stops it. The two are never drained
together. A healthcheck turns unhealthy after 3 failures 30 s apart, so each drain takes up to about
90 s, two drains per deploy (about 3 minutes); past 150 s the deploy warns and goes on. A drained
UI that was not replaced has the marker removed and is waited back to healthy. A container whose
healthcheck ignores the marker (an older configuration) is not drained, and neither is one stopped
for changed Traefik labels. A deploy interrupted during a drain can leave the UI out of rotation:
deploy again with `--ui`.

**Memory:** the standby is a second container with the `ui` limits (512 MB, 0.5 CPU) for the time of
the replacement, about four or five minutes with the two drains: keep that much free on the host.

The UI router retries a request once (`retry`, 2 attempts) when the backend it picked no longer
accepts it. Traefik retries only when nothing of the request reached a backend, so nothing is
replayed. Traefik learns that a container stopped a moment after it did: a request sent to it in that
instant waits for Traefik's dial timeout (30 s by default) before the retry, so it is slow, and can
still fail. A local try saw at most one such request per stop.

**When the `traefik.*` labels of the UI change** (a new host, middleware or entrypoint), Traefik
drops a router that two containers define differently. `deploy.ts` then stops the old UI as soon as
the standby is healthy, which leaves a few seconds of 404 instead of minutes.

## First deploy

```sh
cp deploy/.env.example deploy/.env && chmod 600 deploy/.env   # fill every CHANGE_ME
bun deploy/deploy.ts --dry-run          # the plan, and what the env file still lacks
bun deploy/deploy.ts                    # pull, build, up --wait
```

`--dry-run` pulls, builds and starts nothing and opens no connection; it exits
1 when the env file has problems, so it is also the preflight. The build needs no registry token (the
@softistx packages come from npmjs). Flags: `--env`, `--prefix` (a second stack), `--no-pull`, `--ui`,
`--backup` (see "Backups"), `--timeout`. The deploy prints one line saying whether the backup is off,
local only, or local and offsite. A rerun with nothing changed recreates nothing (with `--ui`, a standby UI still
starts and goes and the UI is recreated behind it, see below).

One deploy runs at a time on the host: `deploy.ts` re-runs itself under
`/var/lock/softistx-deploy.lock` (`--ui`, `--widget` and `--widget-rollback` alike), waits up to
900 s for another app's deploy, and exits 1 without deploying after that. Run it as is, never inside
a `flock` on the same file, which would wait for itself. `--dry-run` takes no lock.

Every container is capped (`deploy.resources.limits`: mongo and api 1 cpu / 1G, ui, minio and
backup 0.5 / 512M, redis 0.25 / 256M, one-shots 0.25 / 256M) because the host caps the VPS CPU.
Healthchecks run every 30 s (a bash TCP probe for mongo, `redis-cli ping`, a bash HTTP probe for
the api, `wget` for the ui), never `mongosh` or `bun -e`; `mongo-init` initiates the replica set
and waits for its primary. Once the stack is healthy, `deploy.ts` runs `docker image prune -f`,
removes this app's previous image tags (never another product's, never one in use) and runs
`docker builder prune -f --filter until=24h`; `--widget` builds no image and prunes nothing.

Sign-in by an e-mailed link is off unless `PULSARIX_MAGIC_LINK=true` in `deploy/.env`.

Check: `docker compose -f deploy/docker-compose.yaml --env-file deploy/.env ps` shows every
service healthy; `GET /ready` answers 200 inside the API container.

## First organisation (bootstrap)

A fresh deployment has no organisation and no account. The operator makes the first one with
`dist/scripts/bootstrap.js`, built by `bun run build:scripts` and shipped in the image. It provisions
the organisation with no account (stamped `SYSTEM_ACTOR`) and mails an invitation, with the role
(`owner` by default) to its first member; accepting the link creates the account.

```sh
docker compose -f deploy/docker-compose.yaml --env-file deploy/.env exec api \
  bun --no-install dist/scripts/bootstrap.js \
  --organisation "Acme" --invite ada@acme.test --name "Ada Lovelace" [--slug acme] [--role owner|admin|member|viewer] [--locale <tag>]
```

It reads the api container's own environment (Mongo, mail, `UI_ORIGIN`). Safe to run again: an
organisation whose slug exists is reused (it must be `active`) and the address's pending
invitation is replaced, so the same line re-sends a lost mail or finishes a run that failed after the organisation was made. An address that is already a member is refused. The logic is
`bootstrapOrganisation` (`src/scripts/bootstrap-organisation.ts`), sharing
`provisionOrganisation` with the `createOrganisation` service.

## Onboarding a host app (provision-widget)

`dist/scripts/provision-widget.js` finds or makes a project and its widget key in an active
organisation (stamped `SYSTEM_ACTOR`, through the projects and intake services) and, with
`--identity`, writes the key's identity secret for the host app.

```sh
docker compose -f deploy/docker-compose.yaml --env-file deploy/.env exec api \
  bun --no-install dist/scripts/provision-widget.js \
  --organisation acme --project "Acme app" [--project-key ACME] \
  --origin https://app.acme.test [--origin ...] [--files on|off] \
  --identity [--rotate-identity] --out /tmp/pulsarix-acme.env
```

Idempotent: the project is found by name or key, the key is the project's enabled one, origins only
grow (same validation as the key mutations: exact origins, `http` for localhost only) and `--files`
sets "Screenshots and files". `--out` gets `PULSARIX_PROJECT_KEY` and, when a secret is generated now,
`PULSARIX_IDENTITY_SECRET`, as a 0600 file renamed into place; an existing file is rewritten only if it
holds PULSARIX_* lines alone. A key that already has a secret keeps it (a notice says so) unless
`--rotate-identity` is given. The secret is never printed.

## Operators of the platform

An operator runs the whole instance from the console: lists the organisations,
suspends and restores them, and manages the other operators. It is not a
membership: an operator reads nothing inside an organisation. The first owner is
made from the server, for an account that already exists and whose address is
proven:

```
bun run operators:grant --email <address> --role owner
```

In the production image, run the built script the same way as the other scripts
(`operators-grant`, beside the server bundle), with the API's environment. It
exits 2 on bad arguments and 1 when it refuses (no such account, address not
proven, or the change would leave no owner). Later operators are invited from the
console.

## Orphaned attachments (attachments-sweep)

`dist/scripts/attachments-sweep.js` lists the bucket and reports the attachment objects that no
record names, in any organisation: what a failed purge or an interrupted upload left. It removes
nothing unless `--apply` is given; read the dry run first.

```sh
docker compose -f deploy/docker-compose.yaml --env-file deploy/.env exec api \
  bun --no-install dist/scripts/attachments-sweep.js [--apply]
```

It prints the orphans (count, bytes, keys) and, apart, what it never removes: the keys of an
organisation the registry does not know, and the number of keys that are not attachments' (the
report files share the bucket). Objects younger than 24 hours are skipped, since an upload writes
its object before its record. If one organisation's database cannot be read, the run fails and
removes nothing.

## Orphaned documents (documents-sweep)

`dist/scripts/documents-sweep.js` does the same for the signing documents' PDFs: an import no
template took, or a file whose publication or signature failed after storing it. A file is held by
a template (archived ones included), a published version (its source and its fillable form) or a
signed sending. It removes nothing unless `--apply` is given; read the dry run first.

```sh
docker compose -f deploy/docker-compose.yaml --env-file deploy/.env exec api \
  bun --no-install dist/scripts/documents-sweep.js [--apply]
```

The same 24 hours and the same exclusions apply: only keys of an organisation's documents are
removed. With `--apply` the records are read again right before deleting, and what is now held is
kept.

## Languages and texts

A language and its texts are data (CONTEXT.md "Languages"): no release, no restart; running
processes read them within 10 seconds. In the api container:

```bash
# Add a language (again: rename it or bring it back), or retire it.
bun dist/scripts/language.js add pt-BR --label en="Portuguese (Brazil)" --label pt-BR="Português (Brasil)"
bun dist/scripts/language.js retire pt-BR

# What there is to translate, by key: {"en": ..., "shipped": ..., "text": null}.
bun dist/scripts/texts-export.js --scope api --language pt-BR --file /tmp/pt-BR.json

# After filling each "text". A value may also be a plain string, or null to drop the text.
bun dist/scripts/texts-import.js --scope api --language pt-BR --file /tmp/pt-BR.json
```

The scopes are `api` (the API's messages and mails), `app` and `widget` (the clients' texts). An
import is all or nothing: an `api` key the code does not have, a broken ICU message or a placeholder
the English text lacks refuses the whole file. An empty `text` is left untranslated. For `app` and
`widget` the API has no English of its own: import the `en` texts first to have them in the export.
A base language (`pt`) can be given texts without being added; its variants read them.

## Mail

The API mails through one transport, `MAIL_TRANSPORT`: unset or `smtp` (the default) sends over SMTP
through `MAIL_URL`; `bumail` sends through bumail's Mail API (`@softistx/mail-bumail`, bumail's
`sendEmail` mutation). `MAIL_FROM` stays `no-reply@softistx.com`; the domain `softistx.com` must be
verified with DKIM in the bumail console, in the Compte that issued the key. The backup's failure
alert keeps using `MAIL_URL`.

- **The key** is one `bumail_...` service key (scope `mail:send`, restricted to `softistx.com`,
  lifetime "Never"), made in bumail's "Mail API" console. It is a file, never a variable:
  `deploy/secrets/bumail.key` (ignored by git; `BUMAIL_KEY_FILE` in `deploy/.env` moves it). Write it
  from a prompt, by rename, so a file already handed to the container's user is replaced:

  ```sh
  (umask 077; read -rs -p 'Service key: ' k && printf '%s' "$k" > deploy/secrets/bumail.key.new && mv -f deploy/secrets/bumail.key.new deploy/secrets/bumail.key; unset k)
  ```

- **The deploy** adds `docker-compose.bumail.yaml` only when that file exists: it sets
  `BUMAIL_API_KEY_FILE`, mounts the key read-only at `/run/secrets/bumail_key` and joins the api
  (and the `ui`, see "The demo and contact forms of the UI") to
  the external network `bumail-internal` (bumail has no public API host: `BUMAIL_API_URL` defaults to
  `http://bumail-app:8090/graphql`). Before `up`, `deploy.ts` hands the file to the image's `bun`
  user, mode 0600, through a root one-shot of the built image (no sudo). After `up` it compares the
  inode of the mounted file with the host file's (never reading either) and recreates the api (and,
  with `--ui`, the `ui`) only when they differ or cannot be read, so a rotated key's new inode is
  mounted. Check the file from inside the container, never as the host user.
- **At start-up** the API refuses to boot with `MAIL_TRANSPORT=bumail` and no key, or a key that does
  not start with `bumail_`. It then sends one probe `sendEmail` from a domain no key may use
  (`invalid.example`): `SEND_DOMAIN_FORBIDDEN` means the key stands, `UNAUTHENTICATED` (a revoked or
  wrong key) stops the boot, an unreachable bumail only warns.
- **Probe**: `bun run mail:probe <to>` (in the api container: `bun dist/scripts/mail-probe.js <to>`)
  sends one fixed test mail through the mailer the server builds from its own config
  (`probeMailer` of `@softistx/mail`) and prints `ok`, `refused: <code>` or `failed: <code>`, never
  a key; exit 1 on a refusal or an outage, 2 on a usage error. It sends a real mail: use your own mailbox.
- **Sending** stays in the background (workers and janus's mails); a `MailFailure` is retried with
  backoff under one `idempotencyKey` per mail, a `MailRefused` (a rejected key included) is final.
- **Switch**: put the key, set `MAIL_TRANSPORT=bumail` in `deploy/.env`, redeploy; watch the Compte's
  "Envois" tab. **Rollback**: unset the variable (or `smtp`) and redeploy; `MAIL_URL` stays required
  for this one release. Once bumail has proved itself, remove SMTP, `MAIL_URL` and the variable in one PR.

## Backups

The backup is **opt-in**: the `backup` service is in the compose profile `backup`, so without
`--backup` or `BACKUP_ENABLED=true` a deploy neither builds nor starts it, nothing about it is
required and the deploy prints "backup off". Until it is on, there is no backup at all, and
`restore.ts` / `restore-drill.ts` (which run inside the `backup` container) are unavailable.

The env file decides where the copies go:

| `BACKUP_S3_ENDPOINT`, `_BUCKET`, `_ACCESS_KEY`, `_SECRET_KEY` | Mode                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------- |
| all four empty or absent                                      | `backup: local only`                                                |
| all four filled in                                            | `backup: local and offsite`                                         |
| some of them (or left at `CHANGE_ME`)                         | refused, naming the missing ones (the deploy, and each nightly run) |

When on, the service dumps the whole Mongo instance with its oplog (one consistent moment) every
night at `BACKUP_HOUR` (UTC) to the `backup-data` volume, keeps `BACKUP_RETENTION_DAYS` days there,
and mails `BACKUP_ALERT_TO` when a run fails or none succeeded for 26 h.
A failed run logs what `mongosh` or `mongodump` said (the URI's credentials masked) and is tried
again 10 minutes later, 3 attempts in all, then the next night; only the last failure mails. A run
stopped after its 6 h limit is not tried again the same night. Its healthcheck turns
unhealthy at 26 h. With a bucket it also copies the dump and a mirror of the media bucket offsite.

### Enable the local backup

1. In `deploy/.env`, set `BACKUP_ENABLED=true` and `MONGO_BACKUP_PASSWORD` (`openssl rand -hex 24`),
   and leave the four `BACKUP_S3_*` absent. `BACKUP_ALERT_TO` is optional but recommended.
2. `bun deploy/deploy.ts --dry-run`, which must end with no problem and print `backup: local only`.
3. Deploy as usual (with `--ui` where the stack runs the UI). `mongo-init` creates the backup user.
4. Take a first dump without waiting for the night, then run the drill:

   ```sh
   docker exec pulsarix-backup backup-run     # <prefix>-pulsarix-backup for a prefixed stack
   bun deploy/restore-drill.ts                # needs `bun install` once on the host (from a login shell, for the npm read token)
   ```

`BACKUP_ENABLED` is read on every stack deploy (not by `--widget` or `--widget-rollback`), so an
ordinary deploy keeps the backup on. Set it to `false` or remove it to turn it off; the running
container stays until `docker compose -f deploy/docker-compose.yaml --env-file deploy/.env
--profile backup stop backup`.

### What a local backup does not protect against

- **The loss of the host or its disk**: the dumps are on the same machine as the database. A dead
  disk, a deleted server or a compromised host takes both.
- **Media files**: attachments are not copied at all. A database restore brings back the records, not
  a lost file.
- A `docker compose down -v`, or anything else that removes the `backup-data` volume.

It does protect against a bad migration or script, or data deleted by mistake, within the retention.
The dumps are not encrypted and hold the whole instance, and they use this host's disk
(about `BACKUP_RETENTION_DAYS` times the size of one dump).

### Offsite bucket, one-time setup

Create a private bucket at the provider, a key limited to it (read and write objects, list), and
an expiry rule of 14 days. The key writes and reads only: it cannot delete or create a bucket, so a
leaked key cannot erase the backups. Put the endpoint, bucket and key in `deploy/.env`
(`BACKUP_S3_*`), then deploy with the backup on.

## Restore and drill

```sh
bun deploy/restore-drill.ts                      # proves the latest dump restores, into scratch databases
bun deploy/restore.ts --yes --confirm default    # DROPS and restores the collections the dump holds
```

The drill restores the latest dump into `drill_<timestamp>_*` databases, compares their
collections with the ones the code defines (`src/modules/registry.ts`), checks that no project's
`issueCounters` entry is behind its highest issue number (a counter kept apart from the issues; a
counter behind would make the next issue collide on `(projectId, number)`; `deploy/numbering.ts`),
prints PASS or FAIL and drops the scratch databases. It never touches live data. Run it after the first deploy and then
monthly. `restore.ts` needs `--yes` and `--confirm <prefix|default>` naming the stack; stop `api`
first when writes may land meanwhile. Options: `--file`, `--database`, and, with a bucket only,
`--offsite` (fetch the dump from it), `--from-prefix` (another stack's offsite folder) and `--media`.
With a local backup those three are refused before anything is restored. The Mongo users are not restored: `mongo-init` recreates them on `up`.

## Rollback

`git checkout <good commit>` in the API checkout, then `bun deploy/deploy.ts --no-pull`. Data
changes are additive (auto sync never drops); a data rollback is a restore.

## Not done yet

The offsite copy: no bucket is configured on staging yet, so the backup there can only be local
(see "Enable the local backup").

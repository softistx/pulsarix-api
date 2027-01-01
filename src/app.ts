import { health } from "@softistx/alxia";
import { clavixEnv } from "@softistx/alxia-clavix/env";
import { clavixPictureHandler } from "@softistx/alxia-clavix/picture";
import { graphql } from "@softistx/alxia-graphql";
import { serverAuth } from "./config/auth";
import {
  clavixViewer,
  type MachineReader,
  serverMachine,
  serverProfiles,
} from "./config/clavix";
import {
  clavixWebhookPlugin,
  serverWebhookSecret,
  type WebhookSecret,
} from "./config/clavix-webhooks";
import {
  type AppTenancy,
  closeDatabases,
  coreMongo,
  tenancyOf,
} from "./config/db";
import { serverMedia } from "./config/media";
import { createPlatformOperators } from "./config/operators";
import { realtime } from "./config/redis";
import { serverTranslation } from "./config/translation";
import { type Access, accessOf, type Membership } from "./core/access";
import { pictureRoutes } from "./core/accounts/picture.routes";
import type { Auth } from "./core/auth";
import { liveProfiles } from "./core/auth/live-profile";
import type { Viewer } from "./core/auth/viewer";
import { logoRoutes, logoStoreOver } from "./core/organisations";
import { accountKey, type PlatformOperators } from "./core/platform";
import type { KernelLimits } from "./core/shared/limits";
import { requestScope } from "./core/tenancy";
import { type BaseOptions, createBase } from "./http/context";
import { clientHeader } from "./http/csrf";
import { graphqlContext } from "./http/graphql-context";
import { graphqlPlugins } from "./http/graphql-plugins";
import { schema } from "./http/schema";
import { clavixMcp, type McpAuth } from "./mcp";
import { mcpRoutes } from "./mcp/mcp.routes";
import type { UploadLimits } from "./modules/attachments/attachments.limits";
import { type Media, useMedia } from "./modules/attachments/attachments.store";
import { mediaPipeline } from "./modules/attachments/routes";
import {
  documentPipeline,
  type SigningLimits,
  serverSigning,
  signingFileRoutes,
  useDocumentStore,
} from "./modules/documents/public";
import {
  requeueTranslations,
  type TranslationSetup,
  useTranslation,
} from "./modules/forms/public";
import { reportFilesReadRoutes } from "./modules/intake/intake.files.read";
import {
  serverIntake,
  serverTicketSecret,
} from "./modules/intake/intake.server";
import { unsubscribeRoutes } from "./modules/intake/intake.unsubscribe";
import { handlerAvatarRoutes } from "./modules/intake/routes/avatar.routes";
import { downloadFileRoutes } from "./modules/intake/routes/downloads.routes";
import { liveRequestRoutes } from "./modules/intake/routes/live.routes";
import { publicLogoRoutes } from "./modules/intake/routes/logo.routes";
import { publicRoutes } from "./modules/intake/routes/public-graphql.routes";
import { requestFileRoutes } from "./modules/intake/routes/requests.routes";
import { trackingFileRoutes } from "./modules/intake/routes/tracking.routes";
import { uploadRoutes } from "./modules/intake/routes/uploads.routes";
import type { PublicIntake } from "./modules/intake/services";
import { unsubscribeSecret } from "./modules/intake/utils/mail.utils";
import type { PushLimits } from "./modules/notifications/notifications.limits";
import {
  useRecipientMembers,
  useTriageTeam,
} from "./modules/notifications/notifications.members";
import { modules } from "./modules/registry";

// The largest body /graphql reads.
export const BODY_LIMIT = 100 * 1024;

// What `createApp` takes: the base options and what a spec gives in place of
// the server's own.
export type AppOptions = BaseOptions & {
  auth?: Auth;
  // The platform's operators (src/config/operators.ts over `auth` and
  // `membership` by default); a spec gives its own.
  operators?: PlatformOperators;
  // The membership reads (janus's by default): the roles the guards ask for.
  // A spec gives its own.
  membership?: Membership;
  // The access catalogue (built from the registry by default); a spec gives
  // the catalogue of a sample module list.
  access?: Access;
  // The tenancy store of the requests (`tenancyOf` over `membership` by
  // default, src/config/db.ts); a spec that needs other collections gives its
  // own. The app closes it with itself.
  tenancy?: AppTenancy;
  // The schema served (the registry's by default).
  schema?: typeof schema;
  // The file store of the attachments (src/config/media.ts by default, none
  // without S3_*); a spec gives its own, or none.
  media?: Media | undefined;
  // The public intake behind /public/graphql (the server's by default: Redis
  // rate limits, the server's mailer); a spec gives its own.
  intake?: PublicIntake;
  // The rate limits of the kernel (Redis's by default, none without Redis);
  // a spec gives its own.
  limits?:
    | (KernelLimits &
        Partial<UploadLimits> &
        Partial<PushLimits> &
        Partial<SigningLimits>)
    | undefined;
  // The translator of the forms, its queue and monthly cap (no translator yet,
  // src/config/translation.ts); a spec gives a fake.
  translation?: TranslationSetup;
  // The signing secret of POST /webhooks/clavix (CLAVIX_WEBHOOK_SECRET_FILE by
  // default); without one the route is not mounted. A spec gives its own.
  webhookSecret?: WebhookSecret;
  // The machine reader of the live Clavix profiles (the server's by default).
  clavixReader?: () => MachineReader;
  // How the account pictures reach their address (`fetch`); a spec gives a fake.
  pictureFetch?: typeof fetch;
  // How /mcp reads its caller (Clavix tokens for its own resource by default,
  // src/mcp/mcp.clavix.ts); a spec gives its own.
  mcp?: McpAuth;
};

// The probes (GET /health, GET /ready), then POST and GET /graphql, the one
// entry point, behind the base's middlewares. /graphql refuses a request
// without `x-pulsarix-client` (src/http/csrf.ts), which Apollo Sandbox is
// given. /ready answers 503 while MongoDB does not: the core database answers
// a ping.
//
// `auth` is janus (src/core/auth) on the core database, which keeps the
// accounts and the memberships. The viewer of /graphql and /media is the
// account of the request's Clavix access token (`clavixViewer`,
// src/config/clavix.ts; in production the API accepts only Clavix tokens)
// unless a spec gives its own `resolveViewer` (janus's session, `janusViewer`)
// or `clavix`, and a member's role from its relations unless a spec
// gives its own `membership`. `access` is the role -> permission catalogue
// built from the modules' manifests.
//
// `context` builds, per request, the kernel's services and the request's
// `scope`, which resolves the organisation of `x-organization-id` (and the
// viewer's role in it) only when a guard asks (src/core/access/guards.ts), so
// no request pays for it that does not need it.
export function createApp(options: AppOptions = {}) {
  const auth = options.auth ?? serverAuth();
  const membership = options.membership ?? auth.membership;
  const access = options.access ?? accessOf(modules);
  const tenancy = options.tenancy ?? tenancyOf(membership);
  const limits = "limits" in options ? options.limits : realtime.limits;
  warnWithoutLimits(limits);
  const media = "media" in options ? options.media : serverMedia;
  useMedia(media);
  useDocumentStore(media);
  useTranslation(options.translation ?? serverTranslation);
  useRecipientMembers(membership);
  useTriageTeam({
    roleOf: (organisationId, accountId) =>
      membership.roleOf(organisationId, accountId),
    holders: (organisationId, role) =>
      auth.membership.holders(organisationId, role),
    mayTriage: (role) => access.roleCan(role, "issue:write"),
  });
  const intake = options.intake ?? serverIntake(tenancy);
  const signing = serverSigning(tenancy, limits);
  const pipeline = mediaPipeline({
    media,
    access,
    scopeOf: (request, viewer) => requestScope(tenancy, request, viewer),
    uploads: limits?.attachmentUpload,
  });
  const documents = documentPipeline({
    media,
    access,
    scopeOf: (request, viewer) => requestScope(tenancy, request, viewer),
    uploads: limits?.attachmentUpload,
  });
  const logos = logoRoutes({
    bucket: media?.bucket,
    core: coreMongo,
    membership,
    access,
    scopeOf: (request, viewer) => requestScope(tenancy, request, viewer),
    uploads: limits?.organisationLogoUpload,
  });
  const logoStore = logoStoreOver(media?.bucket);
  const operators =
    options.operators ??
    createPlatformOperators({
      auth,
      restored: (organisationId) =>
        requeueTranslations(tenancy, organisationId),
    });
  const clavix =
    options.clavix ?? (options.resolveViewer ? undefined : clavixViewer(auth));
  const mcp =
    options.mcp ??
    (options.resolveViewer ? undefined : clavixMcp(auth, options.clavixReader));
  const webhookSecret = options.webhookSecret ?? serverWebhookSecret();
  // The live Clavix profile reads (cached 5 minutes per account): a spec's
  // reader gets a cache of its own.
  const { clavixReader } = options;
  const machine = clavixReader ?? serverMachine;
  const profiles = clavixReader
    ? liveProfiles(() => (query) => clavixReader().user(query))
    : serverProfiles();
  const pictures = pictureRoutes({
    machine,
    issuer: () => clavixEnv({ resource: true }).issuer,
    membership: auth.membership,
    isOperator: async (accountId) =>
      (await operators.roleOf(accountKey(accountId))) !== null,
    ...(options.pictureFetch && { fetch: options.pictureFetch }),
  });
  // The handler's picture, served after the route proved the request is the
  // reporter's: the route is the authorisation, so the picture handler's own
  // check is open.
  let pictureOf: ReturnType<typeof clavixPictureHandler> | undefined;
  const handlerPicture = (request: Request, accountId: string) => {
    pictureOf ??= clavixPictureHandler({
      machine: machine(),
      issuer: clavixEnv({ resource: true }).issuer,
      authorize: () => true,
      ...(options.pictureFetch && { fetch: options.pictureFetch }),
    });
    return pictureOf(request, accountId);
  };
  const app = createBase({
    ...options,
    ...(clavix && { clavix }),
  });
  return (
    app
      .plugin(probes())
      // An account's picture, from the address Clavix gave it
      // (src/core/accounts/picture.routes.ts); the /media guard below is the
      // organisation's files, not this.
      .plugin(pictures.route)
      // A body past 100 KiB is refused (413) before it is read, for /graphql
      // below: a query is a few kilobytes (alxia's production guide, "Cap the body").
      .bodyLimit(BODY_LIMIT)
      // The file routes, beside /graphql (src/modules/attachments): the same
      // CSRF header, Bearer token and `x-organization-id`. Without S3_* they
      // answer 503.
      .group((group) => group.use(pipeline.guard).plugin(pipeline.routes))
      // PUT /media/documents and GET /media/documents/:key, the templates' PDFs.
      .group((group) => group.use(documents.guard).plugin(documents.routes))
      // The organisations' logos (src/core/organisations/organisations.routes.ts).
      .group((group) => group.use(logos.guard).plugin(logos.routes))
      // The report files, read by the team (the same CSRF header, Bearer token
      // and organisation header; src/modules/intake/intake.files.read.ts).
      .plugin(
        reportFilesReadRoutes({
          media,
          access,
          scopeOf: (request, viewer) => requestScope(tenancy, request, viewer),
        }),
      )
      // Clavix's user events (disabled, enabled, deleted), signed; the UI host
      // forwards this one path to the API (deploy/docker-compose.yaml).
      .plugin((group) =>
        webhookSecret.secret || webhookSecret.secretFile
          ? group.plugin(
              clavixWebhookPlugin(auth, webhookSecret, profiles, machine),
            )
          : group,
      )
      // The widget's endpoint and the tracking page's: the one unauthenticated
      // surface, with a schema, a CORS policy and rate limits of its own.
      .plugin(publicRoutes(intake, signing))
      // The PDF a signer is asked to sign (UI server only).
      .plugin(signingFileRoutes(signing))
      // The organisation's logo on the three client pages (UI server only).
      .plugin(publicLogoRoutes(intake, signing, media?.bucket))
      // The files of a report, by signed ticket: PUT /public/media/report-files/<slot>.
      .plugin(uploadRoutes(intake, media))
      // The reporter's own thumbnails, for the tracking page (UI server only).
      .plugin(trackingFileRoutes(intake, media))
      // One report file by the signed, 10-minute link of `downloadUrl` (an MCP
      // agent's read): GET /public/report-files/<ticket>.
      .plugin(downloadFileRoutes(intake, media))
      // One-click unsubscribe of the reporter's e-mails (a signed link).
      .plugin(
        unsubscribeRoutes(tenancy, () =>
          unsubscribeSecret(serverTicketSecret()),
        ),
      )
      // The identified reporter's requests: the live stream and the thumbnails
      // (the identity token in a header, the key in the query).
      .plugin(liveRequestRoutes(intake))
      .plugin(requestFileRoutes(intake, media))
      // The picture of the member handling a request, authorised as the
      // thumbnails are; the route finds the account, never the URL.
      .plugin(handlerAvatarRoutes(intake, handlerPicture))
      // The MCP endpoint and its RFC 9728 document (src/mcp): its own gate, a
      // Clavix token for its own resource, never the /graphql one. Not
      // mounted for a spec that gives a `resolveViewer` and no `mcp`.
      .plugin((group) =>
        mcp
          ? group.use(
              mcpRoutes({
                mcp,
                media,
                // The resolvers' context for the caller, without the /graphql
                // token re-check (an MCP request is one POST, no stream).
                contextOf: (request: Request, viewer: Viewer) =>
                  graphqlContext({
                    auth,
                    membership,
                    access,
                    tenancy,
                    limits,
                    profiles,
                    logos: logoStore,
                    operators,
                  })({
                    request,
                    serverContext: { viewer, request } as never,
                  }),
              }),
            )
          : group,
      )
      .plugin((app) =>
        graphql(app, {
          schema: options.schema ?? schema,
          context: graphqlContext({
            auth,
            membership,
            access,
            tenancy,
            limits,
            profiles,
            logos: logoStore,
            operators,
            ...(clavix && { clavix }),
          }),
          plugins: graphqlPlugins,
          ide: "apollo-sandbox",
          sandbox: { initialHeaders: { [clientHeader]: "apollo-sandbox" } },
        }),
      )
      .onStop(async () => {
        await realtime.close();
        await tenancy.close();
        await closeDatabases();
      })
  );
}

// /health and /ready: Mongo answers a ping within a second. Clavix's keys are
// not part of readiness: an outage answers 503 per request.
function probes() {
  return health({
    checks: {
      mongo: async () =>
        Object.values(await coreMongo.ping({ timeoutMS: 1_000 })).every(
          (result) => result.ok,
        ),
    },
  });
}

// The app the server runs.
export const app = createApp();

export type App = typeof app;

// Without Redis nothing rate-limits these actions: said once, in production.
function warnWithoutLimits(limits: AppOptions["limits"]) {
  if (!limits && Bun.env.NODE_ENV === "production") {
    console.warn(
      "no rate limits (no Redis): organisation creation, sign-up, acceptInvitation, requestEmailVerification and file uploads are not limited",
    );
  }
}

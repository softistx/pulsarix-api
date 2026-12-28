import type { ClavixResource } from "@softistx/alxia-clavix";
import type { ServerContext } from "@softistx/alxia-graphql";
import { viewerMemberships } from "@softistx/alxia-tenancy";
import { type AppTenancy, coreMongo } from "../config/db";
import type { Access, Membership } from "../core/access";
import type { Auth } from "../core/auth";
import type { LiveProfiles } from "../core/auth/live-profile";
import type { Viewer } from "../core/auth/viewer";
import type { LogoStore } from "../core/organisations";
import type { PlatformOperators } from "../core/platform";
import { services } from "../core/services";
import type { KernelLimits } from "../core/shared/limits";
import { requestScope } from "../core/tenancy";
import type { Base } from "./context";

// The per-request context: the kernel's services, the access catalogue, the
// viewer's memberships and the request's tenant scope.
type ContextDeps = {
  auth: Auth;
  membership: Membership;
  access: Access;
  tenancy: AppTenancy;
  limits?: KernelLimits | undefined;
  profiles: LiveProfiles;
  logos: LogoStore;
  clavix?: ClavixResource<Viewer> | undefined;
  operators: PlatformOperators;
};

export function graphqlContext({
  auth,
  membership,
  access,
  tenancy,
  limits,
  profiles,
  logos,
  clavix,
  operators,
}: ContextDeps) {
  // The app's own values (`viewer`…) live in graxia's `serverContext`.
  return ({
    request,
    serverContext,
  }: {
    request: Request;
    serverContext: ServerContext<Base["~context"]>;
  }) => ({
    services: services({
      auth,
      core: coreMongo,
      tenancy,
      request,
      limits,
      profiles,
      logos,
    }),
    profiles,
    operators,
    access,
    memberships: viewerMemberships(
      (organisationId, accountId) =>
        membership.roleOf(organisationId, accountId),
      serverContext.viewer,
    ),
    scope: requestScope(tenancy, request, serverContext.viewer),
    // Re-checks a long-lived stream's token (src/modules/activity): the
    // request is the one the guard accepted, never a copy. Without Clavix
    // (a spec), the viewer the stream opened with.
    stillSignedIn: (): Promise<Viewer | null> =>
      clavix
        ? clavix.streamViewer(serverContext.request)
        : Promise.resolve(serverContext.viewer),
  });
}

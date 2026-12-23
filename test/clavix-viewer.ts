import { defineMiddleware } from "@softistx/alxia";
import type { ClavixResource } from "@softistx/alxia-clavix";
import type { ResolveViewer, Viewer } from "../src/core/auth/viewer";

export type ClavixChange = Record<
  "opened" | "reread",
  (viewer: Viewer) => Viewer
>;

// A Clavix resource reading `read`'s viewer, each time changed.
export function clavixOver(
  read: ResolveViewer,
  change: ClavixChange,
): ClavixResource<Viewer> {
  const through = async (request: Request, as: keyof typeof change) => {
    const viewer = await read(request);
    return viewer && change[as](viewer);
  };
  return {
    viewer: defineMiddleware(async ({ request }, next) =>
      next({ viewer: await through(request, "opened") }),
    ),
    streamViewer: (request: Request) => through(request, "reread"),
  } as unknown as ClavixResource<Viewer>;
}

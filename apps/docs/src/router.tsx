import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

/**
 * The router instance. TanStack Start's own entry (`src/server.ts`, and the
 * client entry it generates) calls getRouter() for each request, so this file
 * builds an instance and nothing else - no page data, no provider, no globals.
 *
 * The route tree beside it is generated from src/routes by the plugin every time
 * dev or build runs, which is what makes a route file the only registration a
 * page needs.
 */
export function getRouter() {
  return createRouter({
    routeTree,
    // The docs are link-dense and every link is a page: preloading on hover is
    // the difference between a fast site and a slow one, and it costs nothing
    // because every route is rendered from data that is already in the bundle.
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultPendingMs: Number.POSITIVE_INFINITY,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

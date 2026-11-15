/**
 * The site's routing: paths, not hashes.
 *
 * The docs used to be a client-only SPA whose whole navigational state was
 * window.location.hash - #button was the Button page. That is invisible to a
 * server: every URL returned the same empty shell, so nothing could be
 * prerendered, linked to with confidence, or read without JavaScript.
 *
 * The URL is now the path (/components/button, /guides/styling, /tokens), which
 * is what a static build can answer with a real document
 * (scripts/prerender-pages.mjs writes one per route). Hash links still work:
 * #button, #guides/styling, #button/api and #button-basic are read once,
 * redirected to the equivalent path with history.replaceState, and then never
 * needed again.
 *
 * Two things are deliberate.
 *
 *  1. The router is data-driven. This module knows the *shapes* of routes
 *     (/components/<name>, /guides/<slug>, /<reference>) but not which
 *     components, guides or reference pages exist: main.tsx hands it a SiteIndex
 *     built from the same registries the pages render from, so a page cannot
 *     exist in the sidebar and not in the router, or vice versa. The same
 *     SiteIndex enumerates the routes the prerenderer writes.
 *  2. Navigation is history.pushState, not a location assignment. The page never
 *     reloads; the App re-renders from the router's snapshot. popstate (the back
 *     and forward buttons) and hashchange (the legacy links) feed the same
 *     notification, so there is one code path into a route change.
 *
 * Deployment: assets are written relative to the page (see the prerenderer), so
 * dist/ can be served from any subdirectory. Internal links have to be absolute
 * to be canonical, so they are built on the document's *asset* base, recovered
 * from the module script's resolved URL - the one thing every page of the build
 * already states about where it is deployed. At the site root that base is "/",
 * and the URLs are the plain ones.
 */

/** Everything the router has to know about the site, supplied by the app. */
export interface SiteIndex {
  /** Component names, which are also their paths under /components/. */
  readonly components: readonly string[];
  /** Guide slugs, which are also their paths under /guides/. */
  readonly guides: readonly string[];
  /** Reference page segments: "tokens", "changelog", ... (one segment each). */
  readonly reference: readonly string[];
  /** Example id -> the component whose page owns it, for legacy #<example> links. */
  readonly exampleOwner: ReadonlyMap<string, string>;
}

/** The global the prerenderer sets to render a page that is not the current URL. */
export const ROUTE_GLOBAL = "__UI_KIT_ROUTE__";

interface RouteBase {
  /** The canonical path: leading slash, no trailing slash, no fragment. */
  readonly path: string;
  /** The URL fragment (an example anchor), without the "#". */
  readonly fragment?: string;
}

/**
 * One route. "not-found" is a route and not an error: it renders the 404 page
 * and is what the build writes to dist/404.html.
 */
export type Route =
  | (RouteBase & { readonly kind: "overview" })
  | (RouteBase & { readonly kind: "sink" })
  | (RouteBase & { readonly kind: "component"; readonly name: string; readonly api: boolean })
  | (RouteBase & { readonly kind: "guide"; readonly slug: string })
  | (RouteBase & { readonly kind: "reference"; readonly route: string })
  | (RouteBase & { readonly kind: "not-found" });

/** The path of a component's page. */
export function componentPath(name: string): string {
  return `/components/${name}`;
}

/** The path of a component's page, at its API table. */
export function componentApiPath(name: string): string {
  return `/components/${name}/api`;
}

/** The path of one written guide. */
export function guidePath(slug: string): string {
  return `/guides/${slug}`;
}

/** The path of a reference page (the segment is its whole path). */
export function referencePath(route: string): string {
  return `/${route}`;
}

export const overviewPath = "/";
export const sinkPath = "/sink";

/** The fragment of an href, without the "#", or undefined when there is none. */
export function fragmentOf(href: string): string | undefined {
  const index = href.indexOf("#");
  return index === -1 ? undefined : href.slice(index + 1) || undefined;
}

/**
 * A path as this site spells it: one leading slash, no trailing slash (except
 * the root), no index.html. A server answers /components/button/ with the same
 * file as /components/button, so both have to parse to the same route.
 */
export function normalizePath(pathname: string): string {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // A malformed escape is the server's problem, not a crash in the router.
  }
  if (path.endsWith("/index.html")) {
    path = path.slice(0, -"/index.html".length);
  }
  const segments = path.split("/").filter((segment) => segment !== "");
  return segments.length === 0 ? "/" : "/" + segments.join("/");
}

/** The route a path names, given what the site actually contains. */
export function parsePath(pathname: string, site: SiteIndex): Route {
  const path = normalizePath(pathname);
  const segments = path.split("/").filter((segment) => segment !== "");
  const first = segments[0];
  const second = segments[1];
  const third = segments[2];

  if (path === "/") {
    return { kind: "overview", path };
  }
  if (first === "components" && second !== undefined) {
    if (!site.components.includes(second)) {
      return { kind: "not-found", path };
    }
    if (segments.length === 2) {
      return { kind: "component", path, name: second, api: false };
    }
    if (segments.length === 3 && third === "api") {
      return { kind: "component", path, name: second, api: true };
    }
    return { kind: "not-found", path };
  }
  if (first === "guides" && segments.length === 2 && second !== undefined && site.guides.includes(second)) {
    return { kind: "guide", path, slug: second };
  }
  if (segments.length === 1) {
    if (first === "sink") {
      return { kind: "sink", path };
    }
    if (first !== undefined && site.reference.includes(first)) {
      return { kind: "reference", path, route: first };
    }
  }
  return { kind: "not-found", path };
}

/** A path plus its fragment, as the router stores it. */
function parseHref(href: string, site: SiteIndex): Route {
  const index = href.indexOf("#");
  const path = index === -1 ? href : href.slice(0, index);
  const fragment = index === -1 ? undefined : href.slice(index + 1) || undefined;
  const route = parsePath(path, site);
  return fragment === undefined ? route : { ...route, fragment };
}

/** Trim slashes from both ends of a legacy target, so "#/button/" is "#button". */
function trimSlashes(target: string): string {
  return target.split("/").filter((segment) => segment !== "").join("/");
}

/**
 * What a legacy hash link points at, as a canonical href, or undefined when it
 * points at nothing this site has (the caller then leaves the URL alone and the
 * route comes out as not-found).
 *
 * This is the one place the old hash URLs are understood: #button is the button
 * page, #button/api its API table, #guides/styling a guide, #tokens a reference
 * page, and #button-basic the button page scrolled to that example - the example
 * keeps a real fragment because it is an anchor on a page, not a page.
 */
export function legacyHref(target: string, site: SiteIndex): string | undefined {
  const raw = target.startsWith("#") ? target.slice(1) : target;
  const trimmed = trimSlashes(raw);
  if (trimmed === "") {
    return overviewPath;
  }
  // An example id first: "<component>-<variant>" is a fragment of the owning
  // page. Its own page is where a reader wants to land.
  const owner = site.exampleOwner.get(trimmed);
  if (owner !== undefined) {
    return componentPath(owner) + "#" + trimmed;
  }
  // A bare component name is what the search index emits for a page hit
  // ("slider"), and what a host is most likely to write by hand. It is not a
  // URL shape the router accepts, so map it before falling through.
  if (site.components.includes(trimmed)) {
    return componentPath(trimmed);
  }
  const prefixed = trimmed.startsWith("components/")
    ? trimmed.slice("components/".length)
    : trimmed;
  if (prefixed !== trimmed && site.components.includes(prefixed)) {
    return componentPath(prefixed);
  }
  const asPath = parsePath("/" + trimmed, site);
  return asPath.kind === "not-found" ? undefined : asPath.path;
}

/** Where the build is deployed, as a path with a trailing slash ("/" at the root). */
function assetBase(): string {
  try {
    const script = document.querySelector('script[type="module"][src]');
    const src = script?.getAttribute("src");
    if (src === null || src === undefined) {
      return "/";
    }
    // Resolved against the document, so a page under /ui-kit/components/button/
    // whose script is "../../assets/index-x.js" answers "/ui-kit/".
    const resolved = new URL(src, document.baseURI).pathname;
    const marker = resolved.lastIndexOf("/assets/");
    return marker === -1 ? "/" : resolved.slice(0, marker + 1);
  } catch {
    // A document without a resolvable script is served from the root, as the
    // dev server does.
    return "/";
  }
}

/** A router bound to one site: the snapshot the App renders and the ways to move. */
export interface Router {
  /** The route the URL (or the prerenderer's global) currently names. */
  current(): Route;
  /** Called after every route change; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Move to a canonical path, pushing (or replacing) a history entry. */
  navigate(path: string, options?: { readonly replace?: boolean }): void;
  /** A canonical path prefixed with the deployment base, for href attributes. */
  href(path: string): string;
  /** A legacy in-app target ("#button", "#guides/x", "#button-basic") as an href. */
  resolve(target: string): string | undefined;
}

/**
 * Builds the router. Reading the initial route, and redirecting a legacy hash,
 * happen here rather than in a React effect: a prerendered page must render the
 * route it was built for with no effects at all, and a visitor arriving on
 * #button must see the button page, not a frame of the overview.
 */
export function createRouter(site: SiteIndex): Router {
  let cachedHref: string | undefined;
  let cachedRoute: Route | undefined;
  let base: string | undefined;
  const listeners = new Set<() => void>();

  /**
   * The route path the location names, with the deployment base taken off.
   *
   * Served from a subdirectory the URL is /ui-kit/components/button, but the
   * route is still /components/button: the base is the prefix the asset URL
   * advertised, and nothing else in the app needs to know it.
   */
  function routePath(): string {
    const prefix = deploymentBase();
    const pathname = window.location.pathname;
    if (prefix === "/") {
      return pathname;
    }
    if (pathname.startsWith(prefix)) {
      return "/" + pathname.slice(prefix.length);
    }
    // "/ui-kit" with no trailing slash is the mount itself.
    return pathname === prefix.slice(0, -1) ? "/" : pathname;
  }

  function readHref(): string {
    const prerenderRoute = (globalThis as Record<string, unknown>)[ROUTE_GLOBAL];
    if (typeof prerenderRoute === "string") {
      return prerenderRoute;
    }
    return routePath() + window.location.hash;
  }

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function deploymentBase(): string {
    if (base === undefined) {
      base = assetBase();
    }
    return base;
  }

  function href(path: string): string {
    const prefix = deploymentBase();
    if (path === "/") {
      return prefix;
    }
    return prefix + (path.startsWith("/") ? path.slice(1) : path);
  }

  function resolve(target: string): string | undefined {
    return legacyHref(target, site);
  }

  /** The canonical URL for a legacy target, or undefined if it names nothing. */
  function targetHref(target: string): string | undefined {
    const path = legacyHref(target, site);
    if (path === undefined) {
      return undefined;
    }
    const index = path.indexOf("#");
    const canonical = index === -1 ? path : path.slice(0, index);
    const fragment = index === -1 ? "" : path.slice(index);
    return href(canonical) + fragment;
  }

  // Bring the entry URL in line before the first render: a legacy hash becomes
  // the path it names, and a trailing slash or index.html becomes canonical, so
  // the rest of the router only ever sees one spelling of a route.
  const prerenderRoute = (globalThis as Record<string, unknown>)[ROUTE_GLOBAL];
  if (typeof prerenderRoute !== "string") {
    const hash = window.location.hash;
    // href() applies the deployment base, so this is the URL the route is
    // canonically spelled at, wherever dist/ is mounted.
    const canonicalPath = href(normalizePath(routePath()));
    const redirected = hash === "" ? undefined : targetHref(hash);
    if (redirected !== undefined) {
      window.history.replaceState(null, "", redirected);
    } else if (canonicalPath !== window.location.pathname) {
      window.history.replaceState(null, "", canonicalPath + hash);
    }
  }

  function onPopState(): void {
    notify();
  }

  function onHashChange(): void {
    const redirected = targetHref(window.location.hash);
    if (redirected === undefined) {
      // A fragment that names no route: an in-page anchor, or junk. The page it
      // is on has not changed.
      return;
    }
    if (redirected !== window.location.pathname + window.location.hash) {
      window.history.replaceState(null, "", redirected);
    }
    notify();
  }

  return {
    current(): Route {
      const hrefNow = readHref();
      if (cachedRoute !== undefined && cachedHref === hrefNow) {
        return cachedRoute;
      }
      cachedHref = hrefNow;
      cachedRoute = parseHref(hrefNow, site);
      return cachedRoute;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      if (listeners.size === 1) {
        window.addEventListener("popstate", onPopState);
        window.addEventListener("hashchange", onHashChange);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          window.removeEventListener("popstate", onPopState);
          window.removeEventListener("hashchange", onHashChange);
        }
      };
    },
    navigate(path: string, options?: { readonly replace?: boolean }): void {
      const index = path.indexOf("#");
      const canonical = index === -1 ? path : path.slice(0, index);
      const fragment = index === -1 ? "" : path.slice(index);
      const url = href(canonical) + fragment;
      if (url === window.location.pathname + window.location.hash) {
        // Same URL: nothing to announce, but a fragment still deserves a jump.
        notify();
        return;
      }
      if (options?.replace === true) {
        window.history.replaceState(null, "", url);
      } else {
        window.history.pushState(null, "", url);
      }
      notify();
    },
    href,
    resolve,
  };
}
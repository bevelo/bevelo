import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

/**
 * The last stop before TanStack Start's router sees a request, which is where
 * next.config.mjs's `rewrites()` used to sit.
 *
 * Every docs page is also served as Markdown by appending ".md" to its URL:
 * /docs/components/button.md and /docs.md. Next expressed that as an `afterFiles`
 * rewrite to the /md route; the router has no rewrite layer, so the server entry
 * rewrites the URL before delegating to it. The response is the /md route's own
 * (content-type, cache-control and 404 included), so the two surfaces cannot
 * disagree.
 */
const MARKDOWN_URL = /^\/docs(\/[^]*)?\.md$/;

/** The /md URL a ".md" docs URL maps to, or undefined when it is a normal page. */
function markdownTarget(pathname: string): string | undefined {
  const match = MARKDOWN_URL.exec(pathname);
  if (match === null) {
    return undefined;
  }
  const slug = (match[1] ?? "").replace(/^\//, "");
  return slug === "" ? "/md" : "/md/" + slug;
}

export default createServerEntry({
  fetch(request, opts) {
    const url = new URL(request.url);
    const target = markdownTarget(url.pathname);
    if (target === undefined) {
      return handler.fetch(request, opts);
    }
    // Only a read is rewritten. Anything else is not a URL this site documents
    // and goes to the router unchanged, which answers it the way the /md route
    // would: 405 from a route without that method, or 404.
    if (request.method !== "GET" && request.method !== "HEAD") {
      return handler.fetch(request, opts);
    }
    // The method, the headers and the query are kept, so the /md route sees the
    // request it would have seen at its own URL.
    const headers = new Headers(request.headers);
    return handler.fetch(new Request(new URL(target + url.search, url), { method: request.method, headers }), opts);
  },
});

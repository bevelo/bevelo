import { markdownResponse } from "@/lib/markdown-response.server";
import { createFileRoute } from "@tanstack/react-router";

/**
 * /md: the docs index as Markdown, which /docs.md is rewritten to (src/server.ts).
 *
 * In Next this was app/md/[[...slug]]/route.ts, a GET handler whose optional
 * catch-all covered both /md and /md/<slug>. A splat route cannot be empty, so
 * the index is its own file and routes/md/$.tsx covers the rest.
 *
 * The page is known at request time (the content collection is built into the
 * module graph), so the route is a server handler and nothing else: no component,
 * no loader, no hydration.
 */
export const Route = createFileRoute("/md")({
  server: {
    handlers: {
      GET: () => markdownResponse([]),
    },
  },
});

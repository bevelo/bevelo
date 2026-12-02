import { markdownResponse } from "@/lib/markdown-response.server";
import { createFileRoute } from "@tanstack/react-router";

/**
 * /md: the docs index as Markdown, which /docs.md is rewritten to (src/server.ts).
 *
 * A splat route cannot be empty, so the index is its own file and routes/md/$.tsx covers the rest.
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

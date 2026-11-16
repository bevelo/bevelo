import { searchResponse } from "@/lib/search.server";
import { createFileRoute } from "@tanstack/react-router";

/**
 * /api/search: fumadocs' search endpoint over the same content the pages render.
 * The index builder is a ".server" module, so this route is the only thing the
 * browser loads and the heavy half never leaves the server.
 */
export const Route = createFileRoute("/api/search")({
  server: {
    handlers: {
      GET: ({ request }) => searchResponse(request),
    },
  },
});

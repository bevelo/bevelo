import { frameworkIds, isFramework } from "@/lib/framework-meta";
import { searchPages } from "@/lib/search-index.server";
import { createFileRoute } from "@tanstack/react-router";

/**
 * /api/search/<framework>: the reference docs' per-framework search index.
 * Each framework's dialog fetches its own, so a Vue reader's results name Vue
 * pages and shared pages, never React's.
 */
export const Route = createFileRoute("/api/search/$framework")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const framework = params.framework;
        if (!isFramework(framework)) {
          return new Response("unknown framework", { status: 404 });
        }
        return Response.json(await searchPages(framework));
      },
    },
  },
});

// Referenced so the route tree's typecheck sees the same list the index does.
void frameworkIds;

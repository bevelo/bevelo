import { DocsPageContent, docsHead } from "@/components/docs-page";
import { splatSlug } from "@/lib/slug";
import { source } from "@/lib/source";
import { createFileRoute, notFound } from "@tanstack/react-router";

/**
 * /docs/<slug>: one route for every docs page, like the [[...slug]] catch-all
 * it replaces. The slug is the page's file path under src/content/docs, so a
 * file is a page and nothing has to be registered.
 *
 * The route is a leaf inside the /docs shell (routes/docs.tsx), not a second
 * layout: the shell renders the sidebar around whatever this renders.
 *
 * A ".md" URL never reaches here - src/server.ts rewrites it to /md before the
 * router sees it, which is what app/md + next.config.mjs's rewrites did.
 */
export const Route = createFileRoute("/docs/$")({
  loader: ({ params }) => {
    if (source.getPage(splatSlug(params._splat)) === undefined) {
      throw notFound();
    }
  },
  head: ({ params }) => docsHead(splatSlug(params._splat)),
  component: DocsPageRoute,
});

function DocsPageRoute() {
  const { _splat } = Route.useParams();
  return <DocsPageContent slug={splatSlug(_splat)} />;
}

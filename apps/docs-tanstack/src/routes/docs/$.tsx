import { DocsPageContent, docsHead, pageTargetOf } from "@/components/docs-page";
import { loadExampleData } from "@/lib/example-data";
import { splatSlug } from "@/lib/slug";
import { source } from "@/lib/source";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";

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
 *
 * A framework component page (/docs/<framework>/components/<name>) also loads
 * its examples' built data here, once per page: the generated modules are a
 * static import() away, and the payload rides the loader into the page so
 * <ComponentExample> reads it synchronously.
 */
export const Route = createFileRoute("/docs/$")({
  loader: async ({ params }) => {
    const slug = splatSlug(params._splat);
    if (source.getPage(slug) === undefined) {
      throw notFound();
    }
    // The shared /docs/components pages predate the per-framework sections;
    // they stay in the content tree as the pages' source of truth, but a
    // reader lands on React's page, the kit's primary framework.
    if (slug[0] === "components" && (slug.length === 1 || slug.length === 2)) {
      const rest = slug.length === 2 && slug[1] !== undefined ? "/" + slug[1] : "";
      throw redirect({ to: "/docs/$", params: { _splat: "react/components" + rest } });
    }
    const target = pageTargetOf(slug);
    if (target?.framework === undefined) {
      return { exampleData: undefined };
    }
    const data = await loadExampleData(target.component, target.framework);
    return {
      exampleData:
        data === undefined
          ? undefined
          : { framework: target.framework, component: target.component, data },
    };
  },
  head: ({ params }) => docsHead(splatSlug(params._splat)),
  component: DocsPageRoute,
});

function DocsPageRoute() {
  const { _splat } = Route.useParams();
  const { exampleData } = Route.useLoaderData();
  return <DocsPageContent slug={splatSlug(_splat)} exampleData={exampleData} />;
}

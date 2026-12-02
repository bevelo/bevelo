import { DocsPageContent, docsHead } from "@/components/docs-page";
import { serializeToc } from "@/components/toc-context";
import { source } from "@/lib/source";
import { createFileRoute, notFound } from "@tanstack/react-router";

// /docs: the docs index, which is the page at src/content/docs/index.mdx. The
// catch-all route beside it serves every other docs page; the two share one
// component so the index is not a special case.
export const Route = createFileRoute("/docs/")({
  // The page has to exist before it renders: the loader is where a slug that the
  // content collection does not have becomes a 404 (Next's dynamicParams = false
  // plus generateStaticParams did the same at build time).
  loader: async () => {
    const page = source.getPage([]);
    if (page === undefined) {
      throw notFound();
    }
    const [loaded] = await Promise.all([page.data.load(), page.data.preload()]);
    return { toc: serializeToc(loaded.toc) };
  },
  head: () => docsHead([]),
  component: DocsIndex,
});

function DocsIndex() {
  const { toc } = Route.useLoaderData();
  return <DocsPageContent slug={[]} toc={toc} />;
}

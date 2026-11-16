import { DocsPageContent, docsHead } from "@/components/docs-page";
import { source } from "@/lib/source";
import { createFileRoute, notFound } from "@tanstack/react-router";

// /docs: the docs index, which is the page at src/content/docs/index.mdx. The
// catch-all route beside it serves every other docs page; the two share one
// component so the index is not a special case.
export const Route = createFileRoute("/docs/")({
  // The page has to exist before it renders: the loader is where a slug that the
  // content collection does not have becomes a 404 (Next's dynamicParams = false
  // plus generateStaticParams did the same at build time).
  loader: () => {
    if (source.getPage([]) === undefined) {
      throw notFound();
    }
  },
  head: () => docsHead([]),
  component: DocsIndex,
});

function DocsIndex() {
  return <DocsPageContent slug={[]} />;
}

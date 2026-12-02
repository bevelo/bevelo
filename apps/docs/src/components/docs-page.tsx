import { ComponentDescription, ComponentTitle } from "@/components/component-meta";
import { DocsArticle, PrevNextButtons } from "@/components/docs-article";
import { CurrentTocProvider } from "@/components/toc-context";
import { getMDXComponents } from "@/components/mdx";
import { PageFramework } from "@/components/site-preferences";
import { ExampleDataContext } from "@/lib/example-data";
import type { DocsFramework, ExamplePageData } from "@/lib/example-data";
import { isDocsFramework } from "@/lib/example-data";
import { ogImageSize } from "@/lib/og-image";
import { registryComponent } from "@/lib/registry";
import { isSection, type Section } from "@/lib/sections";
import { overviewTree, sectionTree } from "@/lib/section-tree";
import { pageTitle, SITE_DESCRIPTION } from "@/lib/site";
import { source } from "@/lib/source";
import type { TableOfContents } from "fumadocs-core/toc";
import { flattenTree } from "fumadocs-core/page-tree";
import { notFound } from "@tanstack/react-router";

// What the Next app's app/docs/[[...slug]]/page.tsx did, as one component. One
// page serves every docs page: the slug is the file path under src/content/docs,
// so the sidebar, the page tree and this page cannot disagree about what exists.
//
// The route files next to it (routes/docs/index.tsx and routes/docs/$.tsx) only
// say which slug they are; the rendering lives here so the two cannot drift.

/** The component and framework section a route is about, or undefined for the guides and indexes. */
export function pageTargetOf(
  slug: string[],
): { component: string; framework?: DocsFramework } | undefined {
  // /docs/<framework>/components/<name> is one framework's page for the
  // component. The shared /docs/components pages are gone - the route
  // redirects them to React's before this ever runs.
  if (slug.length === 3 && slug[1] === "components" && isDocsFramework(slug[0])) {
    const name = slug[2];
    const component = name === undefined ? undefined : registryComponent(name)?.name;
    return component === undefined ? undefined : { component, framework: slug[0] };
  }
  return undefined;
}

function urlOf(slug: string[]): string {
  return "/docs" + (slug.length === 0 ? "" : "/" + slug.join("/"));
}

/** The page's neighbours in its section's sidebar order, like the reference's prev/next. */
function neighbours(url: string, slug: string[]) {
  const first = slug[0] ?? "";
  const section = isSection(first) ? (first as Section) : undefined;
  const tree = section === undefined ? overviewTree() : (sectionTree(section) ?? overviewTree());
  const pages = flattenTree(tree.children);
  const index = pages.findIndex((page) => page.url === url);
  if (index === -1) {
    return { previous: undefined, next: undefined };
  }
  const toNeighbour = (page: (typeof pages)[number] | undefined) =>
    page === undefined ? undefined : { name: page.name, url: page.url };
  return { previous: toNeighbour(pages[index - 1]), next: toNeighbour(pages[index + 1]) };
}

/**
 * One docs page's body. The route decides the slug and that it exists.
 */
export function DocsPageContent({
  slug,
  toc,
  exampleData,
}: {
  slug: string[];
  /** Preloaded headings from the route loader when async MDX is enabled. */
  toc?: TableOfContents | undefined;
  /** The loader's example payload for a framework component page; absent elsewhere. */
  exampleData?: ExamplePageData | undefined;
}) {
  const page = source.getPage(slug);
  if (page === undefined) {
    // Unreachable: the route's loader threw notFound for this slug. Thrown again
    // rather than rendered empty, because the type does not carry that proof.
    throw notFound();
  }
  const target = pageTargetOf(slug);
  const url = page.url ?? urlOf(slug);
  const resolvedToc = toc ?? [];
  const { previous, next } = neighbours(url, slug);
  const MDX = page.data.body;
  const body = <MDX components={getMDXComponents()} />;
  // The loader resolves example data for whatever <ComponentExample> markers
  // the page carries - a component page's own variants, or the several
  // components a core guide embeds - so the provider wraps every page that
  // has any, not only component pages.
  const content =
    exampleData === undefined ? (
      body
    ) : (
      <ExampleDataContext.Provider value={exampleData}>{body}</ExampleDataContext.Provider>
    );

  const article = (
    <DocsArticle
      toc={resolvedToc}
      url={url}
      title={page.data.title}
      description={page.data.description}
      previous={previous}
      next={next}
      header={
        target === undefined ? undefined : (
          /* The reference's title block: one row with the h1, the package chip and the
             prev/next pair, then the description under all of it. Building the row here
             (rather than handing over one opaque header node) is what keeps the title column
             at the article's full measure instead of losing 80px to the buttons. */
          <header data-component-header={target.component} className="not-prose mb-6">
            <div className="flex items-start justify-between gap-4">
              <ComponentTitle component={target.component} framework={target.framework} />
              <PrevNextButtons previous={previous} next={next} />
            </div>
            <ComponentDescription component={target.component} />
          </header>
        )
      }
    >
      {content}
    </DocsArticle>
  );

  const framed =
    target?.framework === undefined ? (
      article
    ) : (
      <PageFramework framework={target.framework}>{article}</PageFramework>
    );

  return (
    <CurrentTocProvider url={url} toc={resolvedToc}>
      {framed}
    </CurrentTocProvider>
  );
}

/**
 * A docs route's head(): what generateMetadata returned under Next.
 *
 * The Open Graph image URL is the same "/og/docs/<slug>"; it is relative, where
 * Next resolved it against metadataBase. A crawler resolves a relative URL
 * against the page it fetched, so the image is still found on every host this
 * app is served from.
 */
export function docsHead(slug: string[]) {
  const page = source.getPage(slug);
  if (page === undefined) {
    return { meta: [] };
  }
  const image = "/og/docs" + (slug.length === 0 ? "" : "/" + slug.join("/"));
  return {
    meta: [
      { title: pageTitle(page.data.title) },
      { name: "description", content: page.data.description ?? SITE_DESCRIPTION },
      { property: "og:type", content: "article" },
      { property: "og:title", content: page.data.title },
      { property: "og:description", content: page.data.description ?? "" },
      { property: "og:image", content: image },
      { property: "og:image:width", content: String(ogImageSize.width) },
      { property: "og:image:height", content: String(ogImageSize.height) },
      { property: "og:image:alt", content: page.data.title },
    ],
  };
}

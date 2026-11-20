import { ComponentHeader } from "@/components/component-meta";
import { PageToc } from "@/components/site/page-toc";
import { getMDXComponents } from "@/components/mdx";
import { ExampleDataContext } from "@/lib/example-data";
import type { DocsFramework, ExamplePageData } from "@/lib/example-data";
import { isDocsFramework } from "@/lib/example-data";
import { ogImageSize } from "@/lib/og-image";
import { registryComponent } from "@/lib/registry";
import { pageTitle, SITE_DESCRIPTION } from "@/lib/site";
import { source } from "@/lib/source";
import { DocsBody, DocsPage } from "fumadocs-ui/page";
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

/**
 * One docs page's body. The route decides the slug and that it exists.
 */
export function DocsPageContent({
  slug,
  exampleData,
}: {
  slug: string[];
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
  const MDX = page.data.body;
  const body = (
    <DocsBody>
      <MDX components={getMDXComponents()} />
    </DocsBody>
  );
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
  return (
    <DocsPage toc={page.data.toc} full={page.data.full} tableOfContent={{ component: <PageToc /> }}>
      {target === undefined ? (
        <>
          {/* The reference article's header: 28px title, subtle description. */}
          <header className="mb-10">
            <h1 className="text-[28px] leading-tight font-medium tracking-[-0.02em] text-balance text-foreground">
              {page.data.title}
            </h1>
            {page.data.description !== undefined && (
              <p className="mt-3 text-[17px] leading-relaxed text-pretty text-subtle sm:text-[15px]">
                {page.data.description}
              </p>
            )}
          </header>
          {content}
        </>
      ) : (
        // The reference's article is narrower than the shell's page column: a
        // 42rem measure, the same as the reference's max-w-2xl prose column.
        <div className="max-w-[42rem]">
          {/* The title carries the package chip and the description sits under
              it, as on the reference's component pages; the MDX's
              <ComponentMeta /> marker follows with the pattern and count links. */}
          <ComponentHeader component={target.component} framework={target.framework} />
          {content}
        </div>
      )}
    </DocsPage>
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

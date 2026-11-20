import { ComponentExample } from "@/components/component-example";
import { ComponentHeader } from "@/components/component-meta";
import { PageToc } from "@/components/site/page-toc";
import { Example } from "@/components/example";
import { getMDXComponents } from "@/components/mdx";
import { ExampleDataContext } from "@/lib/example-data";
import type { DocsFramework, ExamplePageData } from "@/lib/example-data";
import { isDocsFramework } from "@/lib/example-data";
import { ogImageSize } from "@/lib/og-image";
import { registryComponent } from "@/lib/registry";
import { pageTitle, SITE_DESCRIPTION } from "@/lib/site";
import { source } from "@/lib/source";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/page";
import type { MDXComponents } from "mdx/types";
import { notFound } from "@tanstack/react-router";
import type { ComponentProps } from "react";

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
  // The reference's shape: /docs/<framework>/components/<name> is one
  // framework's page for the component; /docs/components/<name> is the older
  // shared page the framework tabs still serve until the content moves.
  if (slug.length === 3 && slug[1] === "components" && isDocsFramework(slug[0])) {
    const name = slug[2];
    const component = name === undefined ? undefined : registryComponent(name)?.name;
    return component === undefined ? undefined : { component, framework: slug[0] };
  }
  if (slug.length !== 2 || slug[0] !== "components") {
    return undefined;
  }
  const name = slug[1];
  const component = name === undefined ? undefined : registryComponent(name)?.name;
  return component === undefined ? undefined : { component };
}

/**
 * A section heading on a component page: the reference draws a hairline from an
 * h2 to the right edge, and links the heading to itself without the page icon
 * fumadocs' default heading adds. The id comes from the MDX heading slug.
 */
function heading(level: 2 | 3 | 4) {
  const Tag = level === 2 ? "h2" : level === 3 ? "h3" : "h4";
  return function Heading({ id, children, ...props }: ComponentProps<"h2">) {
    return (
      <Tag
        id={id}
        className={
          (level === 2
            ? "mt-14 mb-4 flex items-center gap-4 text-lg leading-snug font-medium tracking-[-0.01em] after:h-px after:flex-1 after:bg-fd-border/70 "
            : "mt-10 mb-3 text-[17px] leading-snug font-medium sm:text-[15px] ") +
          "scroll-mt-28 text-fd-foreground"
        }
        {...props}
      >
        {id ? (
          <a
            href={`#${id}`}
            className="no-underline outline-none hover:no-underline focus-visible:underline focus-visible:underline-offset-4"
          >
            {children}
          </a>
        ) : (
          children
        )}
      </Tag>
    );
  };
}

/**
 * The prose a component page's generated MDX renders around its examples, in
 * the reference docs' type scale. An example's caption is its prose: the
 * component itself supplies the live example, its framework tabs and the source
 * toggle, so a variant's section reads title, caption, example.
 */
const componentProse: MDXComponents = {
  h2: heading(2),
  h3: heading(3),
  h4: heading(4),
  p: (props) => <p className="my-4 text-[17px] leading-[1.65] text-fd-foreground/75 sm:text-[15px]" {...props} />,
  ul: (props) => (
    <ul
      className="my-4 flex list-disc flex-col gap-1.5 ps-5 text-[17px] leading-[1.65] text-fd-foreground/75 marker:text-fd-foreground/25 sm:text-[15px]"
      {...props}
    />
  ),
  ol: (props) => (
    <ol
      className="my-4 flex list-decimal flex-col gap-1.5 ps-5 text-[17px] leading-[1.65] text-fd-foreground/75 marker:text-fd-foreground/40 sm:text-[15px]"
      {...props}
    />
  ),
  li: (props) => <li className="ps-1 [&>p]:my-0" {...props} />,
  hr: () => <hr className="my-10 border-fd-border/70" />,
};

/**
 * The MDX components for one page. A component page's MDX is a marker per
 * variant (scripts/generate-content.mjs writes one <Example id="..." /> under
 * each variant's heading, in registry order); this page supplies the component
 * the markers belong to, so the page renders every variant of the component it
 * documents and no MDX marker can show another component's example.
 */
function pageComponents(target: { component: string; framework?: DocsFramework } | undefined): MDXComponents {
  if (target === undefined) {
    return getMDXComponents();
  }
  return getMDXComponents({
    // A framework page's markers are <ComponentExample name="<component>/<variant>" />
    // and read the loader's data from context; the shared page's markers stay
    // <Example id="<component>-<variant>" /> until its content moves.
    ...(target.framework === undefined
      ? { Example: (props: { id: string }) => <Example component={target.component} id={props.id} /> }
      : {}),
    ...componentProse,
  });
}

/** One docs page's body. The route decides the slug and that it exists. */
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
      <MDX components={pageComponents(target)} />
    </DocsBody>
  );
  return (
    <DocsPage toc={page.data.toc} full={page.data.full} tableOfContent={{ component: <PageToc /> }}>
      {target === undefined ? (
        <>
          <DocsTitle>{page.data.title}</DocsTitle>
          <DocsDescription>{page.data.description}</DocsDescription>
          {body}
        </>
      ) : (
        // The reference's article is narrower than the shell's page column: a
        // 42rem measure, the same as the reference's max-w-2xl prose column.
        <div className="max-w-[42rem]">
          {/* The title carries the package chip and the description sits under
              it, as on the reference's component pages; the MDX's
              <ComponentMeta /> marker follows with the pattern and count links. */}
          <ComponentHeader component={target.component} />
          {exampleData === undefined ? (
            body
          ) : (
            <ExampleDataContext.Provider value={exampleData}>{body}</ExampleDataContext.Provider>
          )}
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

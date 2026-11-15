import { ComponentHeader } from "@/components/component-meta";
import { PageToc } from "@/components/site/page-toc";
import { Example } from "@/components/example";
import { getMDXComponents } from "@/components/mdx";
import { ogImageSize } from "@/lib/og";
import { registryComponent } from "@/lib/registry";
import { source } from "@/lib/source";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/page";
import type { MDXComponents } from "mdx/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ComponentProps } from "react";

// Ported from apps/docs/app/docs/[section]/[[...slug]]/page.tsx and
// components/docs-page.tsx in the reference. One route serves every docs page:
// the slug is the file path under src/content/docs, so the sidebar, the page
// tree and this route cannot disagree about what exists.
export const dynamicParams = false;

/** The component a route is about, or undefined for the guides and indexes. */
function componentOf(slug: string[]): string | undefined {
  if (slug.length !== 2 || slug[0] !== "components") {
    return undefined;
  }
  const name = slug[1];
  return name === undefined ? undefined : registryComponent(name)?.name;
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
 * each variant's heading, in registry order); this route supplies the component
 * the markers belong to, so the page renders every variant of the component it
 * documents and no MDX marker can show another component's example.
 *
 * The rest of the overrides are presentation: the reference's section headings
 * and prose, applied to component pages only, so guides keep the default docs
 * typography.
 */
function pageComponents(component: string | undefined): MDXComponents {
  if (component === undefined) {
    return getMDXComponents();
  }
  return getMDXComponents({
    Example: (props: { id: string }) => <Example component={component} id={props.id} />,
    ...componentProse,
  });
}

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params;
  const page = source.getPage(slug);
  if (page === undefined) {
    notFound();
  }
  // The component page's example sections carry the framework tabs themselves
  // (components/example.tsx): every variant of the component, each with the
  // React example and the compiled Vue, Solid and Svelte ports, with the adapter
  // source behind a toggle. Rendering a second, source-only tab block here would
  // be the same tabs twice.
  const component = componentOf(slug);
  const MDX = page.data.body;
  return (
    <DocsPage toc={page.data.toc} full={page.data.full} tableOfContent={{ component: <PageToc /> }}>
      {component === undefined ? (
        <>
          <DocsTitle>{page.data.title}</DocsTitle>
          <DocsDescription>{page.data.description}</DocsDescription>
          <DocsBody>
            <MDX components={pageComponents(component)} />
          </DocsBody>
        </>
      ) : (
        // The reference's article is narrower than the shell's page column: a
        // 42rem measure, the same as the reference's max-w-2xl prose column.
        <div className="max-w-[42rem]">
          {/* The title carries the package chip and the description sits under
              it, as on the reference's component pages; the MDX's
              <ComponentMeta /> marker follows with the pattern and count links. */}
          <ComponentHeader component={component} />
          <DocsBody>
            <MDX components={pageComponents(component)} />
          </DocsBody>
        </div>
      )}
    </DocsPage>
  );
}

export function generateStaticParams() {
  return source.getPages().map((page) => ({ slug: page.slugs }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const { slug = [] } = await params;
  const page = source.getPage(slug);
  if (page === undefined) {
    return {};
  }
  const image = "/og/docs" + (slug.length === 0 ? "" : "/" + slug.join("/"));
  return {
    title: page.data.title,
    description: page.data.description,
    openGraph: {
      title: page.data.title,
      description: page.data.description,
      images: [{ url: image, ...ogImageSize, alt: page.data.title }],
    },
  };
}

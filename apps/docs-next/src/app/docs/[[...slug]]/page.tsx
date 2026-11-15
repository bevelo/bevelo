import { Example } from "@/components/example";
import { getMDXComponents } from "@/components/mdx";
import { ogImageSize } from "@/lib/og";
import { registryComponent } from "@/lib/registry";
import { source } from "@/lib/source";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/page";
import type { MDXComponents } from "mdx/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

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
 * The MDX components for one page. A component page's MDX is a marker per
 * variant (scripts/generate-content.mjs writes one <Example id="..." /> under
 * each variant's heading, in registry order); this route supplies the component
 * the markers belong to, so the page renders every variant of the component it
 * documents and no MDX marker can show another component's example.
 */
function pageComponents(component: string | undefined): MDXComponents {
  if (component === undefined) {
    return getMDXComponents();
  }
  return getMDXComponents({
    Example: (props: { id: string }) => <Example component={component} id={props.id} />,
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
  const MDX = page.data.body;
  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <MDX components={pageComponents(componentOf(slug))} />
      </DocsBody>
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

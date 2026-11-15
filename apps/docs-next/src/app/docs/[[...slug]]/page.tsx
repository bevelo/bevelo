import { FrameworkTabs } from "@/components/framework-tabs";
import { getMDXComponents } from "@/components/mdx";
import { frameworkExample } from "@/lib/frameworks";
import { frameworkLabel } from "@/lib/framework-meta";
import { ogImageSize } from "@/lib/og";
import { registryComponent } from "@/lib/registry";
import { source } from "@/lib/source";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

// Ported from apps/docs/app/docs/[section]/[[...slug]]/page.tsx and
// components/docs-page.tsx in the reference. One route serves every docs page:
// the slug is the file path under src/content/docs, so the sidebar, the page
// tree and this route cannot disagree about what exists.
export const dynamicParams = false;

/** The component a page documents, when it is one. */
function componentFor(slug: string[]): string | undefined {
  return slug.length === 2 && slug[0] === "components" ? slug[1] : undefined;
}

export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params;
  const page = source.getPage(slug);
  if (page === undefined) {
    notFound();
  }
  const component = componentFor(slug);
  const doc = component === undefined ? undefined : registryComponent(component);
  const example =
    component === undefined || doc === undefined
      ? undefined
      : frameworkExample(
          component,
          doc.examples.map((entry) => entry.id),
        );
  const MDX = page.data.body;
  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <MDX components={getMDXComponents()} />
        {example === undefined ? null : (
          <FrameworkTabs
            title={page.data.title}
            panels={example.panels}
            missing={example.missing.map((id) => frameworkLabel(id))}
          />
        )}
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

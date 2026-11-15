import { pageMarkdown } from "@/lib/page-markdown";
import { source } from "@/lib/source";
import { notFound } from "next/navigation";

// Every docs page as Markdown, at the same URL plus ".md": the rewrite in
// next.config.mjs sends /docs/<slug>.md here, and /docs.md to /md. Static,
// because the content is; the file is generated at build time with the page.

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return source.getPages().map((page) => ({ slug: page.slugs }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug?: string[] }> },
) {
  const { slug = [] } = await params;
  const markdown = pageMarkdown(slug);
  if (markdown === undefined) {
    notFound();
  }
  return new Response(markdown, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
}

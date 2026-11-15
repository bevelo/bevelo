import { renderOgImage } from "@/lib/og";
import { frameworkLabel, isFramework } from "@/lib/framework-meta";
import { source } from "@/lib/source";

// An Open Graph image per route: /og/components/button has the button page's
// card, /og/docs/components/button the same one, and /og/for/react the
// framework section's. The route is dynamic on purpose: crawlers fetch these,
// readers never do, so rendering one on demand costs no build time and the URL
// never goes stale when a page's title changes.

const SITE_DESCRIPTION =
  "A component kit with its own kernel: a signal graph, a state machine runtime, a description renderer and a platform layer.";

const CACHE = "public, max-age=86400, immutable";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string[] }> },
) {
  const { slug } = await params;
  const path = slug[0] === "docs" ? slug.slice(1) : slug;
  const page = source.getPage(path);
  if (page !== undefined) {
    const section = page.slugs.length === 0 ? "Docs" : page.slugs[0] === "components" ? "Components" : "Guides";
    return renderOgImage({
      title: page.data.title,
      description: page.data.description,
      section,
      cacheControl: CACHE,
    });
  }

  const [root, second] = path;
  if (root === "for" && second !== undefined && isFramework(second)) {
    const title = "ui-kit for " + frameworkLabel(second);
    return renderOgImage({ title, description: SITE_DESCRIPTION, section: "Framework sections", cacheControl: CACHE });
  }
  // A route with no page and no framework section is not a route this site
  // has, so its image is a 404 rather than a card about nothing.
  return new Response("Not found", { status: 404 });
}
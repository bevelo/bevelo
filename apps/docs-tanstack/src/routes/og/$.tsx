import { frameworkLabel, isFramework } from "@/lib/framework-meta";
import { renderOgImage } from "@/lib/og.server";
import { splatSlug } from "@/lib/slug";
import { source } from "@/lib/source";
import { createFileRoute } from "@tanstack/react-router";

// An Open Graph image per route: /og/components/button has the button page's
// card, /og/docs/components/button the same one, and /og/for/react the framework
// section's. The route renders on demand - crawlers fetch these, readers never
// do - so an image costs no build time and its URL never goes stale when a page's
// title changes, which is what the Next route did by being dynamic on purpose.

const SITE_DESCRIPTION =
  "A component kit with its own kernel: a signal graph, a state machine runtime, a description renderer and a platform layer.";

const CACHE = "public, max-age=86400, immutable";

export const Route = createFileRoute("/og/$")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const slug = splatSlug(params._splat);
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
      },
    },
  },
});

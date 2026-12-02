import { renderOgImage } from "@/lib/og.server";
import { frameworkSections } from "@/lib/site";
import { splatSlug } from "@/lib/slug";
import { source } from "@/lib/source";
import { createFileRoute } from "@tanstack/react-router";

// An Open Graph image per route: /og/docs/react/components/button has the
// button page's card, and each framework section's index has its own. The
// route renders on demand - crawlers fetch these, readers never do - so an
// image costs no build time and its URL never goes stale when a page's title
// changes, which is what the Next route did by being dynamic on purpose.

const CACHE = "public, max-age=86400, immutable";

export const Route = createFileRoute("/og/$")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const slug = splatSlug(params._splat);
        const path = slug[0] === "docs" ? slug.slice(1) : slug;
        const page = source.getPage(path);
        if (page !== undefined) {
          const section =
            page.slugs.length === 0
              ? "Docs"
              : frameworkSections.some((section) => section.id === page.slugs[0])
                ? "Frameworks"
                : "Guides";
          return renderOgImage({
            title: page.data.title,
            description: page.data.description,
            section,
            cacheControl: CACHE,
          });
        }
        // A route with no page is not a route this site has, so its image is a
        // 404 rather than a card about nothing.
        return new Response("Not found", { status: 404 });
      },
    },
  },
});

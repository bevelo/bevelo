import { SiteHeader } from "@/components/site/site-header";
import { SiteMobileBar } from "@/components/site/site-mobile-bar";
import { SITE_DESCRIPTION } from "@/lib/site";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
// The kit's tokens and base layer first, then this app's chrome and Tailwind
// on top. Geist comes before all of it because global.css resolves --font-sans
// to the family these two files declare. Example styles are not here: each
// <ComponentExample> figure links the sheets its own bundle needs, the same
// lazy contract the reference docs site uses.
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@ui-kit/styles/tokens.css";
import "@/styles/global.css";

/**
 * The document. What app/layout.tsx said in Next, said as a route.
 *
 * Two things moved:
 *
 * - `export const metadata` became head(). TanStack Router's head() returns the
 *   same fields Next's Metadata did (title, description, openGraph), as the meta
 *   tags themselves; the template Next applied to a child page's title is gone
 *   with it, so lib/site.ts's pageTitle() spells the suffix at each call site.
 * - The Geist class Next's font loader put on <html> is gone: the fonts are
 *   self-hosted by @fontsource-variable/geist (next/font only works under Next)
 *   and global.css names their families directly.
 *
 * RootProvider is the TanStack adapter of the same provider: it hands fumadocs
 * TanStack Router's Link, usePathname, useRouter and useParams
 * (fumadocs-core/framework/tanstack), so the sidebar's active link, the search
 * dialog's navigation and any fumadocs link land in the router rather than
 * reloading the document.
 */
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { title: "ui-kit" },
      { name: "description", content: SITE_DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ui-kit" },
      { property: "og:title", content: "ui-kit" },
      { property: "og:description", content: SITE_DESCRIPTION },
    ],
  }),
  component: Root,
  notFoundComponent: NotFound,
});

function Root() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <HeadContent />
      </head>
      <body className="site-body">
        <RootProvider>
          <SiteHeader />
          <SiteMobileBar />
          <Outlet />
        </RootProvider>
        <Scripts />
      </body>
    </html>
  );
}

/** The 404: Next had a default one, so this one is intentionally plain. */
function NotFound() {
  return (
    <main className="docs-home">
      <p className="docs-home-eyebrow">404</p>
      <h1>This page does not exist.</h1>
      <p className="docs-home-lead">
        The docs are generated from the component registry, so a page exists exactly when its
        component does. Start from <a href="/docs">the docs index</a>.
      </p>
    </main>
  );
}

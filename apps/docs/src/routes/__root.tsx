import { IconTooltip } from "@/components/icon-tooltip";
import { Link } from "@/components/link";
import { MobileNav } from "@/components/mobile-nav";
import { Search } from "@/components/search";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { SitePreferences } from "@/components/site-preferences";
import { Preferences } from "@/lib/preferences";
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
 * (fumadocs-core/framework/tanstack), so links and the active state land in the
 * router rather than reloading the document.
 *
 * The chrome is the reference docs': the desktop header, the phone header and
 * its menu, the search dialog and the footer, with the preference attributes
 * (theme, framework, package manager, styling) set before first paint by the
 * inline script and kept in step by <Preferences>.
 */
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { title: "Bevelo" },
      { name: "description", content: SITE_DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Bevelo" },
      { property: "og:title", content: "Bevelo" },
      { property: "og:description", content: SITE_DESCRIPTION },
    ],
  }),
  component: Root,
  notFoundComponent: NotFound,
});

// The same attributes lib/preferences.ts reflects, read before first paint so
// a saved theme or framework never flashes the default. Values are the JSON
// createPreferences writes.
const preferenceScript = `(()=>{try{const d=document.documentElement;for(const[k,a]of[["theme","data-color-scheme"],["framework","data-framework"],["tabs:package-manager","data-package-manager"],["tabs:styling","data-styling"]]){const v=JSON.parse(localStorage.getItem(k)??"null");if(typeof v==="string"&&v!=="")d.setAttribute(a,v)}}catch{}})()`;

function Root() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: preferenceScript }} />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <HeadContent />
      </head>
      <body className="flex min-h-dvh flex-col bg-canvas font-sans text-foreground">
        {/* fumadocs' provider would mount next-themes on the same "theme"
            storage key our preferences own, leaving class and
            data-color-scheme to disagree; the kit's attribute system is the
            only theme store here. */}
        <RootProvider components={{ Link }} theme={{ enabled: false }}>
          <Preferences>
            <SitePreferences>
              <SiteHeader />
              <MobileNav />
              <Outlet />
              <SiteFooter />
              <Search />
              <IconTooltip />
            </SitePreferences>
          </Preferences>
        </RootProvider>
        <Scripts />
      </body>
    </html>
  );
}

/** The 404: Next had a default one, so this one is intentionally plain. */
function NotFound() {
  return (
    <main className="container mx-auto max-w-2xl px-6 py-24">
      <p className="font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground">404</p>
      <h1 className="mt-2 text-2xl font-medium tracking-tight text-foreground">
        This page does not exist.
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        The docs are generated from the component registry, so a page exists exactly when its
        component does. Start from{" "}
        <a
          href="/docs"
          className="text-foreground underline decoration-foreground/25 underline-offset-[3px] hover:decoration-foreground"
        >
          the docs index
        </a>
        .
      </p>
    </main>
  );
}

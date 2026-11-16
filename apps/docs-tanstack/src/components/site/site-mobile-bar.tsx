import { Logo } from "@/components/site/logo";
import { frameworks } from "@/lib/framework-meta";
import { ChevronDown } from "lucide-react";
// The framework adapter's Link and usePathname, over TanStack Router.
import { Link, usePathname } from "fumadocs-core/framework";
import { useState } from "react";

/**
 * The bar under the lg breakpoint. The reference swaps its whole header for a
 * phone menu; ours keeps a single row so the home page has a way into the docs
 * without a second navigation to maintain.
 */
export function SiteMobileBar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <div className="site-mobile-bar">
      <div className="site-container site-mobile-inner">
        <Link href="/" aria-label="ui-kit home" className="site-brand">
          <span aria-hidden className="site-brand-slash">/</span>
          <Logo />
        </Link>
        <button
          type="button"
          className="site-nav-link site-menu-trigger"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          Menu
          <ChevronDown aria-hidden className="site-menu-caret" />
        </button>
      </div>
      {open && (
        <nav aria-label="Sections" className="site-container site-mobile-menu">
          <Link href="/docs" className="site-nav-link">Docs</Link>
          <Link href="/docs/components" className="site-nav-link">Components</Link>
          <Link href="/docs/getting-started" className="site-nav-link">Guides</Link>
          <span className="site-mobile-frameworks">
            {frameworks.map((framework) => (
              <Link
                key={framework.id}
                href={"/for/" + framework.id}
                className="site-nav-link"
                aria-current={pathname.startsWith("/for/" + framework.id) ? "page" : undefined}
              >
                {framework.label}
              </Link>
            ))}
          </span>
        </nav>
      )}
    </div>
  );
}

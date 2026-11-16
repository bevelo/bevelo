import { Logo } from "@/components/site/logo";
import { NavLink } from "@/components/site/nav-link";
import { frameworks } from "@/lib/framework-meta";
import { ChevronDown } from "lucide-react";
// The framework adapter's Link and usePathname, over TanStack Router. The nav
// links' own current state is what marks them, so they go through NavLink: the
// router's prefix matching would mark /docs and /docs/components current at once.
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
          <NavLink href="/docs" className="site-nav-link" activeOptions={{ exact: true }}>Docs</NavLink>
          <NavLink href="/docs/components" className="site-nav-link" activeOptions={{ exact: true }}>Components</NavLink>
          <NavLink href="/docs/getting-started" className="site-nav-link" activeOptions={{ exact: true }}>Guides</NavLink>
          <span className="site-mobile-frameworks">
            {frameworks.map((framework) => (
              <NavLink
                key={framework.id}
                href={"/for/" + framework.id}
                className="site-nav-link"
                aria-current={pathname.startsWith("/for/" + framework.id) ? "page" : undefined}
                activeOptions={{ exact: true }}
              >
                {framework.label}
              </NavLink>
            ))}
          </span>
        </nav>
      )}
    </div>
  );
}

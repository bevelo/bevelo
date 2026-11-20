import { GitHubLink } from "@/components/site/github-link";
import { Logo } from "@/components/site/logo";
import { NavLink } from "@/components/site/nav-link";
import { SiteSearch } from "@/components/site/site-search";
import { ThemeToggle } from "@/components/site/theme-toggle";
import { frameworkSections, inFrameworkSection } from "@/lib/site";
import { ChevronDown } from "lucide-react";
// fumadocs' framework adapter: TanStack Router answers the Link and the hook.
import { Link, usePathname } from "fumadocs-core/framework";
import { useEffect, useId, useRef, useState } from "react";

// The sections the reference's top bar names. Our docs have no agents guide, so
// the bar carries the four sections that exist. Component pages live inside
// each framework section, so Components links React's canonical index.
const sections = [
  { title: "Docs", href: "/docs" },
  { title: "Frameworks", href: "/docs" },
  { title: "Components", href: "/docs/react/components" },
  { title: "Guides", href: "/docs/getting-started" },
] as const;

const guideUrls = new Set([
  "/docs/getting-started",
  "/docs/guides",
  "/docs/guides/styling",
  "/docs/guides/keyboard-and-focus",
  "/docs/guides/server-rendering",
  "/docs/guides/accessibility",
]);

function isCurrent(href: string, pathname: string): boolean {
  if (href === "/docs") {
    return pathname === "/docs" || (pathname.startsWith("/docs/") && !inFrameworkSection(pathname) && !guideUrls.has(pathname));
  }
  if (href === "/docs/react/components") {
    return inFrameworkSection(pathname) && pathname.includes("/components");
  }
  return guideUrls.has(pathname);
}

function FrameworkMenu() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = inFrameworkSection(pathname);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (root.current !== null && !root.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="site-menu" ref={root}>
      <button
        type="button"
        className="site-nav-link site-menu-trigger"
        aria-expanded={open}
        aria-controls={id}
        data-current={current ? "" : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        Frameworks
        <ChevronDown aria-hidden className="site-menu-caret" />
      </button>
      {/* Mounted while closed too, so the trigger's aria-controls always
          resolves; hidden keeps it out of the tab order and the accessibility
          tree until the menu opens. */}
      <ul id={id} className="site-menu-list" hidden={!open}>
        {frameworkSections.map((section) => (
          <li key={section.id}>
            <NavLink
              className="site-menu-item"
              href={section.href}
              activeOptions={{ exact: true }}
              onClick={() => setOpen(false)}
            >
              {section.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The site's top bar: the lockup, the sections, and the three actions the
 * reference keeps at the end. It is the desktop bar; on narrower screens the
 * docs layout's own header carries the menu and the search.
 */
export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="site-header">
      <div className="site-container site-header-inner">
        <Link href="/" aria-label="ui-kit home" className="site-brand">
          <span aria-hidden className="site-brand-slash">/</span>
          <Logo />
        </Link>
        <nav aria-label="Sections" className="site-nav">
          {sections.map((section) =>
            section.title === "Frameworks" ? (
              <FrameworkMenu key={section.title} />
            ) : (
              <NavLink
                key={section.title}
                href={section.href}
                className="site-nav-link"
                aria-current={isCurrent(section.href, pathname) ? "page" : undefined}
                data-current={isCurrent(section.href, pathname) ? "" : undefined}
                activeOptions={{ exact: true }}
              >
                {section.title}
              </NavLink>
            ),
          )}
        </nav>
        <div className="site-header-actions">
          <Link className="site-quickstart" href="/docs/getting-started">
            Quickstart
          </Link>
          <SiteSearch />
          <GitHubLink />
          <ThemeToggle />
        </div>
      </div>
      <div className="site-container" aria-hidden>
        <div className="site-header-rule" />
      </div>
    </header>
  );
}

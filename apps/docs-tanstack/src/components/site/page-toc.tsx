import type { TOCProps } from "fumadocs-ui/layouts/docs/page/slots/toc";
import { useActiveAnchor, useTOCItems } from "fumadocs-ui/components/toc";
import { ArrowUpRight, CircleArrowUp } from "lucide-react";
// The framework adapter's Link and usePathname, over TanStack Router.
import { Link, usePathname } from "fumadocs-core/framework";

/** The notice the column ends on, under a hairline. */
export function BetaNote({ className }: { className?: string }) {
  return (
    <div className={className === undefined ? "site-beta" : "site-beta " + className}>
      <p className="site-beta-text">
        ui-kit is pre-1.0, so some APIs may still change.{" "}
        <Link href="/docs/changelog" className="site-beta-link">
          Learn more
          <ArrowUpRight aria-hidden className="size-3.5" />
        </Link>
      </p>
    </div>
  );
}

/**
 * The right rail: the page's headings, then the two things a reader reaches for
 * at the bottom of a long page, then the beta note. The docs page renders this
 * through fumadocs' `toc.main` slot, so the anchor provider and the active
 * heading come from there and this file owns only the markup.
 */
export function PageToc(_props: TOCProps) {
  const items = useTOCItems();
  const active = useActiveAnchor();
  const pathname = usePathname();
  const entries = items.filter((item) => item.depth <= 3);

  return (
    <nav aria-label="On this page" className="site-toc">
      {entries.length > 0 && (
        <>
          <div className="site-toc-label">On this page</div>
          <ul className="site-toc-list">
            {entries.map((item) => {
              const current = active === item.url.slice(1);
              return (
                <li key={item.url}>
                  <a
                    href={item.url}
                    aria-current={current ? "location" : undefined}
                    data-depth={item.depth > 2 ? "3" : "2"}
                    className="site-toc-link"
                  >
                    {item.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div className="site-toc-rule" />
      <div className="site-toc-actions">
        <a
          className="site-toc-action"
          href={pathname + ".md"}
          target="_blank"
          rel="noreferrer"
        >
          <ArrowUpRight aria-hidden className="size-4" />
          Open as Markdown
        </a>
        <button
          type="button"
          className="site-toc-action"
          onClick={() => {
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
          }}
        >
          <CircleArrowUp aria-hidden className="size-4" />
          Scroll to top
        </button>
      </div>
      <BetaNote />
    </nav>
  );
}

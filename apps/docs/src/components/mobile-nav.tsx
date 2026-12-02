"use client";

// Ported from the reference docs' mobile-nav.tsx, adapted: the reference's
// popover anchors a full-height panel to the header through its positioning
// engine; this app's kit popover anchors to its trigger only, so the panel is
// a fixed layer under the header with the same box, scroll and dismissal.
// The page tree loads lazily - importing it statically would pull every MDX
// body into the root chunk for the home page's benefit.

import { BetaCard } from "@/components/beta-card";
import { HeaderCopyPrompt } from "@/components/copy-prompt";
import { GitHubLink } from "@/components/github-link";
import { Logo } from "@/components/site/logo";
import { SearchTrigger, useSearchOpen } from "@/components/search";
import { useCurrentUrl, useFrameworkSwitch, useMenuLink } from "@/components/section-nav";
import { FrameworkCheck, useSection } from "@/components/site-preferences";
import { ThemeToggle } from "@/components/theme-toggle";
import { frameworkIds, frameworks, isFramework } from "@/lib/framework-meta";
import { menu } from "@/lib/menu";
import { type Section } from "@/lib/sections";
import { Link, usePathname } from "fumadocs-core/framework";
import type { Root } from "fumadocs-core/page-tree";
import { cn } from "cn";
import { ArrowUpRightIcon } from "lucide-react";
import * as React from "react";

const itemClass =
  "flex min-h-10 items-center rounded-md px-3 text-[15px] text-subtle outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:bg-foreground/5 focus-visible:text-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground";

const groupLabel =
  "px-3 pb-1 pt-5 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase";

function MobileNav({ docs = true }: { docs?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const searching = useSearchOpen();
  const pathname = usePathname();
  const section = useSection();
  const header = React.useRef<HTMLElement>(null);
  const [hidden, setHidden] = React.useState(false);
  const [tree, setTree] = React.useState<Root | undefined>(undefined);

  // The tree is only needed for the page list, and only on docs pages.
  React.useEffect(() => {
    if (!open || tree !== undefined || section === undefined) {
      return;
    }
    let current = true;
    void import("@/lib/section-tree").then((module) => {
      if (current) {
        setTree(module.docsTree());
      }
    });
    return () => {
      current = false;
    };
  }, [open, section, tree]);

  // Search can navigate while the menu is open, so the menu closes on any navigation.
  React.useEffect(() => setOpen(false), [pathname]);
  React.useEffect(() => {
    if (searching) {
      setOpen(false);
    }
  }, [searching]);

  // The menu is a full panel under the header; Escape and scroll-lock are its
  // whole dismissal contract.
  React.useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  React.useEffect(() => {
    let last = window.scrollY;
    let anchor = last;
    let down = true;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > last !== down && y !== last) {
        down = y > last;
        anchor = last;
      }
      last = y;
      if (y < 56 || (!down && anchor - y > 120)) {
        setHidden(false);
      } else if (down && y - anchor > 8) {
        setHidden(true);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      ref={header}
      data-mobile-header
      data-hidden={hidden && !open && !searching ? "" : undefined}
      data-open={open || searching ? "" : undefined}
      data-docs={docs ? "" : undefined}
      className="group/header container sticky top-0 z-10 flex h-14 items-center gap-3 bg-canvas transition-transform duration-200 data-hidden:-translate-y-[calc(100%+12px)] motion-reduce:transition-none lg:hidden"
    >
      <Link
        href="/"
        aria-label="Bevelo home"
        className="hit-area flex items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <Logo className="h-[18px] w-auto" />
      </Link>
      <div className="ms-auto flex items-center gap-1">
        <HeaderCopyPrompt className="me-1.5 h-7 px-2.5 text-[13px]" />
        <SearchTrigger
          grow
          className="hit-area flex size-8 items-center justify-center rounded-2xl text-sm text-foreground outline-none transition-colors hover:bg-foreground/[0.06] focus-visible:ring-3 focus-visible:ring-ring/30 max-sm:[&>span]:sr-only max-sm:[&_svg]:size-5 sm:h-8 sm:w-auto sm:gap-2 sm:ps-2.5 sm:pe-3"
        />
        <GitHubLink grow className="text-foreground hover:bg-foreground/[0.06] [&_svg]:size-5" />
        <button
          type="button"
          aria-label="Menu"
          aria-expanded={open}
          data-press="grow"
          onClick={() => setOpen((value) => !value)}
          className="relative -me-1.5 inline-flex size-8 touch-manipulation after:absolute after:-inset-1.5 items-center justify-center rounded-2xl outline-none transition-colors hover:bg-foreground/[0.06] focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          <MenuIcon open={open} />
        </button>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-6 -bottom-px h-px sm:inset-x-8">
        <span className={cn("absolute inset-x-0 top-0 h-px", docs ? "bg-foreground/[0.06]" : "bg-foreground")} />
      </div>
      {open && (
        <div className="fixed inset-x-0 top-14 bottom-0 z-40 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-canvas pb-10 lg:hidden">
          <MobileMenu section={section} tree={tree} onNavigate={() => setOpen(false)} />
        </div>
      )}
    </header>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <span data-open={open ? "" : undefined} className="group/icon relative size-5">
      <span className="absolute start-0 top-[0.375rem] h-[1.5px] w-5 bg-foreground transition-transform duration-100 group-data-open/icon:[transform:translateY(0.1875rem)_rotate(-45deg)] motion-reduce:transition-none" />
      <span className="absolute start-0 top-[0.75rem] h-[1.5px] w-5 bg-foreground transition-transform duration-100 group-data-open/icon:[transform:translateY(-0.1875rem)_rotate(45deg)] motion-reduce:transition-none" />
    </span>
  );
}

type Group = { label?: string | undefined; pages: { name: string; url: string }[] };

// The page tree as labeled groups, read like the sidebar: a separator or a
// folder starts one, and the pages after it join it.
function groupPages(nodes: Root["children"], label?: string): Group[] {
  const groups: Group[] = [{ label, pages: [] }];
  for (const node of nodes) {
    if (node.type === "separator") {
      groups.push({ label: String(node.name), pages: [] });
    } else if (node.type === "page") {
      groups[groups.length - 1]!.pages.push({ name: String(node.name), url: node.url });
    } else if (node.type === "folder") {
      const inner = groupPages(node.children, node.index ? undefined : String(node.name));
      for (const group of inner) {
        if (group.label !== undefined || group.pages.length > 0) {
          groups.push(group);
        }
      }
    }
  }
  return groups.filter((group) => group.pages.length > 0 || group.label !== undefined);
}

function MobileMenu({
  section,
  tree,
  onNavigate,
}: {
  section: Section | undefined;
  tree: Root | undefined;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const link = useMenuLink(section);
  const frameworkSwitch = useFrameworkSwitch();
  const current = useCurrentUrl(tree);

  const groups = React.useMemo(() => {
    if (tree === undefined) {
      return [];
    }
    // The current section's subtree, like the desktop sidebar's.
    const first = pathname.split("/")[2] ?? "";
    const folder = tree.children.find(
      (node) =>
        node.type === "folder" &&
        node.children.some(
          (child) => child.type === "page" && child.url === `/docs/${first}`,
        ),
    );
    const nodes = folder?.type === "folder" ? folder.children : tree.children;
    return groupPages(nodes);
  }, [tree, pathname]);

  const frameworkSection = section !== undefined && isFramework(section);

  return (
    <div className="container flex flex-col px-0 pt-2">
      <nav aria-label="Sections" className="flex flex-col">
        {menu.map((item) => {
          if (item.href.startsWith("http")) {
            return null;
          }
          const { href, current: isCurrent } = link(item.href);
          return (
            <Link
              key={item.href}
              href={href}
              aria-current={isCurrent ? "page" : undefined}
              onClick={onNavigate}
              className={itemClass}
            >
              {item.title}
            </Link>
          );
        })}
      </nav>

      {frameworkSection && (
        <>
          <div className={groupLabel}>Framework</div>
          <nav aria-label="Framework" className="flex flex-col">
            {frameworkIds.map((framework) => (
              <Link
                key={framework}
                href={frameworkSwitch.href(framework)}
                onClick={(event) => {
                  frameworkSwitch.onClick(framework)(event);
                  if (!event.defaultPrevented) {
                    onNavigate();
                  }
                }}
                aria-current={section === framework ? "page" : undefined}
                className={cn(itemClass, "justify-between")}
              >
                {frameworks[framework].label}
                <FrameworkCheck framework={framework} />
              </Link>
            ))}
          </nav>
        </>
      )}

      {groups.map((group, index) => (
        <div key={index}>
          {group.label !== undefined && <div className={groupLabel}>{group.label}</div>}
          <nav aria-label={group.label ?? "Pages"} className="flex flex-col">
            {group.pages.map((page) => (
              <Link
                key={page.url}
                href={page.url}
                aria-current={page.url === current ? "page" : undefined}
                onClick={onNavigate}
                className={itemClass}
              >
                {page.name}
              </Link>
            ))}
          </nav>
        </div>
      ))}

      <div className="mt-8 flex flex-col gap-4 px-3">
        <HeaderCopyPrompt className="w-full justify-center" />
        <div className="flex items-center justify-between">
          <a
            href="https://github.com/bevelo/bevelo"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 text-[13px] text-subtle outline-none hover:text-foreground"
          >
            GitHub
            <ArrowUpRightIcon aria-hidden className="size-3.5" />
          </a>
          <ThemeToggle />
        </div>
        <BetaCard />
      </div>
    </div>
  );
}

export { MobileNav };

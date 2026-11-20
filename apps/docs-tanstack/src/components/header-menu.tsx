"use client";

// Ported from the reference docs' header-menu.tsx. The reference drives its
// dropdown with a navigation-menu primitive; this app's kit has none that
// matches, so the panel opens on hover and focus-within - the same moments the
// reference's does - with the reference's exact classes.

import { cn } from "cn";
import { FrameworkCheck, useSection } from "@/components/site-preferences";
import { useFrameworkSwitch, useMenuLink } from "@/components/section-nav";
import { frameworkIds, frameworks, isFramework } from "@/lib/framework-meta";
import { menu } from "@/lib/menu";
import { Link } from "fumadocs-core/framework";
import { ChevronDownIcon } from "lucide-react";
import * as React from "react";

const itemClassName =
  "inline-flex items-center rounded-md py-1.5 text-sm text-subtle outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 data-current:text-foreground";

function HeaderMenu() {
  const section = useSection();
  const link = useMenuLink(section);
  const frameworkSwitch = useFrameworkSwitch();

  return (
    <nav aria-label="Sections" className="flex items-center gap-6">
      {menu.map((item) => {
        if (item.href.startsWith("http")) {
          return null;
        }
        const { href, current } = link(item.href);
        if (item.href === "/docs/frameworks") {
          return (
            <div key={item.href} className="group relative">
              <button
                type="button"
                data-current={current ? "" : undefined}
                className={cn("group/menu gap-1 cursor-default", itemClassName)}
                aria-haspopup="true"
              >
                {item.title}
                <ChevronDownIcon className="size-3.5 text-subtle transition-transform duration-200 group-data-open/menu:rotate-180 group-hover/menu:rotate-180 motion-reduce:transition-none" />
              </button>
              <div className="invisible absolute start-0 top-full z-20 pt-2 opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
                <ul className="min-w-44 rounded-2xl bg-popover p-1 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground outline-none dark:ring-foreground/10">
                  {frameworkIds.map((framework) => {
                    const item = {
                      href: frameworkSwitch.href(framework),
                      onClick: frameworkSwitch.onClick(framework),
                      "aria-current":
                        section === framework ? ("page" as const) : undefined,
                      className:
                        "relative flex min-h-7 items-center rounded-xl py-1.5 ps-2 pe-8 text-subtle outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground",
                    };
                    const content = (
                      <>
                        {frameworks[framework].label}
                        <FrameworkCheck framework={framework} className="absolute end-2" />
                      </>
                    );
                    // On a shared page every choice points at the page being
                    // read, so TanStack's Link would mark all five as the
                    // current page; the click only saves the preference anyway.
                    return frameworkSwitch.shared ? (
                      <li key={framework}>
                        <a {...item}>{content}</a>
                      </li>
                    ) : (
                      <li key={framework}>
                        <Link {...item}>{content}</Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        }
        return (
          <Link
            key={item.href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={itemClassName}
          >
            {item.title}
          </Link>
        );
      })}
    </nav>
  );
}

export { HeaderMenu };

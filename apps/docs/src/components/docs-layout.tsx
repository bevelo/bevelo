// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

// The docs grid: a fixed
// sidebar column, the article column, and the right rail the article brings
// itself. The tree comes from docsTree() (the family-grouped page tree this
// app already builds); sectionTree picks a section's subtree out of it.

import { Sidebar } from "@/components/sidebar";
import { StylingNotePopover } from "@/components/styling-note";
import { docsTree, overviewTree, sectionTree } from "@/lib/section-tree";
import { isSection, type Section } from "@/lib/sections";
import { usePathname } from "fumadocs-core/framework";
import type { Root } from "fumadocs-core/page-tree";
import type { ReactNode } from "react";

function sectionOf(pathname: string): Section | undefined {
  const segment = pathname.split("/")[2] ?? "";
  return isSection(segment) ? segment : undefined;
}

function DocsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const section = sectionOf(pathname);
  const full = docsTree();
  const tree: Root =
    section === undefined
      ? overviewTree(full)
      : (sectionTree(section, full) ?? overviewTree(full));

  return (
    <div data-docs="" className="container flex flex-1 flex-col max-lg:px-0">
      <div className="flex flex-1">
        {/* Size containment keeps the sidebar from making a short page taller than the window. */}
        <aside className="relative hidden w-64 shrink-0 border-e border-foreground/[0.06] contain-size lg:block">
          <div className="sticky top-[4.375rem] flex max-h-[min(100%,calc(100dvh-4.375rem))] flex-col pt-2">
            <Sidebar tree={tree} />
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <main className="flex">{children}</main>
        </div>
      </div>
      <StylingNotePopover />
    </div>
  );
}

export { DocsLayout };

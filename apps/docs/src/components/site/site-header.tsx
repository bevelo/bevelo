// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

import { HeaderCopyPrompt } from "@/components/copy-prompt";
import { GitHubLink } from "@/components/github-link";
import { HeaderMenu } from "@/components/header-menu";
import { Logo } from "@/components/site/logo";
import { SearchTrigger } from "@/components/search";
import { Link } from "fumadocs-core/framework";

function SiteHeader() {
  return (
    <header className="sticky top-0 z-10 hidden bg-canvas lg:block">
      <div className="container flex h-16 items-center">
        <div className="flex shrink-0 items-center gap-4">
          <Link
            href="/"
            aria-label="Bevelo home"
            className="hit-area flex items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
          >
            <Logo className="h-5 w-auto" />
          </Link>
        </div>
        <div className="ms-10">
          <HeaderMenu />
        </div>
        <div className="ms-auto flex items-center gap-4">
          <HeaderCopyPrompt />
          <SearchTrigger
            label="Search the docs"
            shortcut
            icon={false}
            className="flex h-8 w-48 items-center gap-2.5 whitespace-nowrap rounded-2xl border border-foreground px-3 text-sm text-subtle outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
          />
          <GitHubLink className="border border-foreground text-foreground hover:bg-foreground/[0.06]" />
        </div>
      </div>
      <div aria-hidden="true" className="container">
        <div className="relative h-[6px]">
          <span className="absolute inset-x-0 top-[5px] h-px bg-[color-mix(in_oklab,var(--foreground)_30%,var(--canvas))] [header:has(~[data-docs])_&]:bg-foreground/[0.06]" />
        </div>
      </div>
    </header>
  );
}

export { SiteHeader };

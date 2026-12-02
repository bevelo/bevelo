// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

// The site's preference controls, over the preference stores in
// lib/preferences.ts (it wraps @bevelo/core's createPreferences
// and reflects each value onto a data-* attribute itself, so there is no kit
// <Preferences> element to mount).

import { type Framework, isFramework } from "@/lib/framework-meta";
import {
  RenderedFramework,
  setFramework,
  useFramework,
} from "@/lib/preferences";
import { isSection } from "@/lib/sections";
import { usePathname } from "fumadocs-core/framework";
import { CheckIcon } from "lucide-react";
import { cn } from "cn";
import type { ReactNode } from "react";
import * as React from "react";

/** The section of the page being read, from its path. */
function useSection() {
  const segment = usePathname().split("/")[2] ?? "";
  return isSection(segment) ? segment : undefined;
}

function SitePreferences({ children }: { children: ReactNode }) {
  const section = useSection();

  React.useEffect(() => {
    if (section && isFramework(section)) {
      setFramework(section);
    }
  }, [section]);

  return <>{children}</>;
}

// The remembered framework, from the attribute the preference sets before the page
// paints, so the check doesn't move after hydration. React until one is saved.
const savedCheck: Record<Framework, string> = {
  react:
    "[html[data-framework]:not([data-framework='']):not([data-framework=react])_&]:invisible",
  vue: "invisible [html[data-framework=vue]_&]:visible",
  svelte: "invisible [html[data-framework=svelte]_&]:visible",
  "web-components": "invisible [html[data-framework=web-components]_&]:visible",
  solid: "invisible [html[data-framework=solid]_&]:visible",
};

/** A check on the current framework: the page's, else the remembered one, else React. */
function FrameworkCheck({
  framework,
  className,
}: {
  framework: Framework;
  className?: string;
}) {
  const section = useSection();
  const shown =
    section && isFramework(section)
      ? section === framework
        ? ""
        : "invisible"
      : savedCheck[framework];
  return (
    <CheckIcon aria-hidden className={cn("size-4 shrink-0", shown, className)} />
  );
}

/** The framework a page was built for, which its framework's tabs, snippets and links hydrate as. */
function PageFramework({
  framework,
  children,
}: {
  framework: Framework;
  children: ReactNode;
}) {
  return <RenderedFramework value={framework}>{children}</RenderedFramework>;
}

/** The framework the reader last picked or last read a framework page in. */
function useReaderFramework(): Framework {
  const [framework] = useFramework();
  return framework;
}

/** Content for one framework inside a shared page: it renders only while the
 * reader's framework is the named one, like a framework tab's body. */
function FrameworkContent({
  value,
  children,
}: {
  value: Framework;
  children: ReactNode;
}) {
  const [framework] = useFramework();
  return framework === value ? children : null;
}

export {
  FrameworkCheck,
  FrameworkContent,
  PageFramework,
  SitePreferences,
  useReaderFramework,
  useSection,
};

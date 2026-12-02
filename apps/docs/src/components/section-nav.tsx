// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

// Framework links are plain links whose href already names the target,
// and the shared-page case is a preventDefault plus a preference write.

import { type Framework, isFramework } from "@/lib/framework-meta";
import { menu } from "@/lib/menu";
import { setFramework, useSavedFramework } from "@/lib/preferences";
import { docsUrls } from "@/generated/docs-urls";
import { frameworkHref, sharedSections, type Section } from "@/lib/sections";
import { flattenTree, type Root } from "fumadocs-core/page-tree";
import { usePathname } from "fumadocs-core/framework";
import type * as React from "react";

function useMenuLink(section?: Section) {
  const saved = useSavedFramework();
  const pathname = usePathname();
  const activeLink = menu.findLast(
    ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
  );
  const current = section && isFramework(section) ? section : undefined;
  const framework = current ?? saved;
  const onComponents =
    !!current && pathname.startsWith(`/docs/${current}/components`);
  return (href: string) => {
    // Get Started and Core share a sidebar, so Docs covers both.
    if (href === "/docs") {
      return { href, current: pathname === "/docs" || section === "core" };
    }
    if (href === "/docs/frameworks") {
      return {
        href: framework ? `/docs/${framework}` : href,
        current: !!current && !onComponents,
      };
    }
    if (href === "/docs/components") {
      return {
        href: framework ? `/docs/${framework}/components` : href,
        current: onComponents,
      };
    }
    return { href, current: href === activeLink?.href };
  };
}

// Switching framework keeps the page: a framework's page goes to its copy in the
// other, and Get Started, Core, Agents and Guides stay put, as they're built for
// every framework. Anywhere else goes to the framework's introduction.
function useFrameworkSwitch() {
  const pathname = usePathname();
  const section = pathname.split("/")[2] ?? "";
  const shared = pathname === "/docs" || section in sharedSections;
  const href = (framework: Framework) =>
    isFramework(section)
      ? frameworkHref(pathname, framework, docsUrls as unknown as string[])
      : shared
        ? pathname
        : `/docs/${framework}`;
  // A shared page stays put: saving the choice is enough.
  const onClick =
    (framework: Framework) => (event: React.MouseEvent<HTMLElement>) => {
      if (
        !shared ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      setFramework(framework);
    };
  return { href, onClick, shared };
}

// The sidebar link for the page being read. A page the sidebar doesn't list,
// like a changelog post, gets the closest link above it.
function useCurrentUrl(tree?: Root) {
  const pathname = usePathname();
  const urls = tree ? flattenTree(tree.children).map((page) => page.url) : [];
  if (urls.includes(pathname)) {
    return pathname;
  }
  return urls
    .filter((url) => pathname.startsWith(`${url}/`))
    .sort((a, b) => b.length - a.length)[0];
}

export { useCurrentUrl, useFrameworkSwitch, useMenuLink };

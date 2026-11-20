"use client";

import type { TableOfContents } from "fumadocs-core/toc";
import * as React from "react";

// The page being read, so the sidebar can expand the active page's own
// headings without every page's TOC riding along in the layout's props.
// docs-page provides { url, toc } for the rendered page; the sidebar reads it
// only for the node whose url matches.
const CurrentTocContext = React.createContext<{ url: string; toc: TableOfContents } | undefined>(undefined);

function CurrentTocProvider({
  url,
  toc,
  children,
}: {
  url: string;
  toc: TableOfContents;
  children: React.ReactNode;
}) {
  return <CurrentTocContext.Provider value={{ url, toc }}>{children}</CurrentTocContext.Provider>;
}

function useToc(url: string | undefined): TableOfContents | undefined {
  const current = React.useContext(CurrentTocContext);
  return current !== undefined && current.url === url ? current.toc : undefined;
}

export { CurrentTocProvider, useToc };

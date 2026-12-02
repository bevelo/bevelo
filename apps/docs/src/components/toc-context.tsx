"use client";

import { useMatches } from "@tanstack/react-router";
import type { TableOfContents } from "fumadocs-core/toc";
import * as React from "react";

/** Plain JSON representation of a heading item so route loaderData can serialize across SSR. */
type SerializableTocItem = {
  title: string;
  url: string;
  depth: number;
};

function nodeText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(nodeText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return nodeText(node.props.children);
  }
  return "";
}

function serializeToc(toc: TableOfContents): SerializableTocItem[] {
  return toc.map((item) => ({
    title: nodeText(item.title),
    url: item.url,
    depth: item.depth,
  }));
}

// The page being read, so the sidebar can expand the active page's own
// headings without every page's TOC riding along in the layout's props.
// Route loaders serialize plain-text TOC entries in loaderData so
// useMatches() resolves them synchronously on both SSR and client transitions.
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
  const matches = useMatches();
  if (url === undefined) {
    return undefined;
  }
  if (current !== undefined && current.url === url) {
    return current.toc;
  }
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const match = matches[i];
    const data = match?.loaderData as { toc?: TableOfContents } | undefined;
    if (data?.toc !== undefined && match?.pathname === url) {
      return data.toc;
    }
  }
  return undefined;
}

export { CurrentTocProvider, serializeToc, useToc };
export type { SerializableTocItem };

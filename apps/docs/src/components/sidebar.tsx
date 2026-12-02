// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

// The tree and the current page
// come from the docs layout; the active page's own TOC arrives through
// CurrentTocContext (docs-page provides it), because only the active page's
// headings ever render here and pulling every page's TOC into the layout
// would bundle them all.

import { BetaCard } from "@/components/beta-card";
import { useCurrentUrl } from "@/components/section-nav";
import { useToc } from "@/components/toc-context";
import { Link } from "fumadocs-core/framework";
import { AnchorProvider, useActiveAnchor, type TableOfContents } from "fumadocs-core/toc";
import type * as PageTree from "fumadocs-core/page-tree";
import { cn } from "cn";
import * as React from "react";

// A long sidebar opens at its top, so this brings the page's link into view when it's out of sight.
// It runs as an inline script too, so it uses nothing from outside its own body. The script's source
// is a string rather than the function's toString(): the server and client bundles transpile it
// differently, and a serialized function would hydrate-mismatch. Keep the two in step.
function revealCurrent(list: Element) {
  const link = list.querySelector('[aria-current="page"]');
  if (!link) {
    return;
  }
  const box = list.getBoundingClientRect();
  const item = link.getBoundingClientRect();
  if (item.top >= box.top && item.bottom <= box.bottom) {
    return;
  }
  list.scrollTop += item.top - box.top - (box.height - item.height) / 2;
}

const revealCurrentScript = `(function (list) {
	var link = list.querySelector('[aria-current="page"]');
	if (!link) {
		return;
	}
	var box = list.getBoundingClientRect();
	var item = link.getBoundingClientRect();
	if (item.top >= box.top && item.bottom <= box.bottom) {
		return;
	}
	list.scrollTop += item.top - box.top - (box.height - item.height) / 2;
})(document.currentScript.parentElement)`;

const noSubscribe = () => () => {};

// The router opens a plain click inside a transition, so its page can take a moment.
// The clicked link is marked at once instead, and React confirms it with the new page.
function markOpening(event: React.MouseEvent<HTMLAnchorElement>) {
  if (
    event.button !== 0 ||
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const link = event.currentTarget;
  link
    .closest("nav")
    ?.querySelector('[aria-current="page"]')
    ?.removeAttribute("aria-current");
  link.setAttribute("aria-current", "page");
}

function Sidebar({ tree }: { tree: PageTree.Root }) {
  const current = useCurrentUrl(tree);
  const scroller = React.useRef<HTMLDivElement>(null);
  // The script below only belongs in the server's HTML. A script React adds in the browser
  // never runs, so those renders leave it out and rely on the effect.
  const hydrated = React.useSyncExternalStore(noSubscribe, () => true, () => false);

  React.useEffect(() => {
    const list = scroller.current;
    if (!list) {
      return;
    }
    // Measured once the page has painted, so the new page isn't laid out early.
    let timeout: ReturnType<typeof setTimeout>;
    const frame = requestAnimationFrame(() => {
      timeout = setTimeout(() => revealCurrent(list));
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
    };
  }, [current]);

  return (
    <div className="flex min-h-0 flex-col">
      <div
        ref={scroller}
        className="min-h-0 flex-1 p-1 -m-1 overflow-x-hidden overflow-y-auto overscroll-y-contain pt-10 pe-4 pb-8 scrollbar-none"
      >
        <nav aria-label="Docs">
          <Nodes nodes={tree.children} current={current} />
        </nav>
        {/* Runs as the HTML arrives, so the list is already in place when the page first paints. */}
        {!hydrated && (
          <script
            dangerouslySetInnerHTML={{
              __html: revealCurrentScript,
            }}
          />
        )}
        {/* The page's own column shows it from xl, beside the contents. */}
        <BetaCard className="mt-8 xl:hidden" />
      </div>
    </div>
  );
}

const groupLabel =
  "mb-2.5 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase";

function Nodes({
  nodes,
  current,
}: {
  nodes: PageTree.Node[];
  current?: string | undefined;
}) {
  return (
    <ul className="flex flex-col">
      {nodes.map((node, index) => {
        if (node.type === "separator") {
          return (
            <li key={index} className={cn(groupLabel, "mt-8 first:mt-0")}>
              {node.name}
            </li>
          );
        }
        if (node.type === "folder") {
          return (
            <li key={index}>
              <Folder folder={node} current={current} />
            </li>
          );
        }
        return (
          <li key={node.url}>
            <PageLink page={node} active={node.url === current} />
          </li>
        );
      })}
    </ul>
  );
}

function Folder({
  folder,
  current,
}: {
  folder: PageTree.Folder;
  current?: string | undefined;
}) {
  return (
    <div className="mt-8">
      {folder.index ? (
        <Link
          href={folder.index.url}
          aria-current={folder.index.url === current ? "page" : undefined}
          className={cn(
            groupLabel,
            "block w-fit rounded-md underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30",
          )}
        >
          {folder.name}
        </Link>
      ) : (
        <div className={groupLabel}>{folder.name}</div>
      )}
      <Nodes nodes={folder.children} current={current} />
    </div>
  );
}

function PageLink({ page, active }: { page: PageTree.Item; active: boolean }) {
  // Only the active page's headings show, and the page provides its own TOC.
  const toc = useToc(active ? page.url : undefined);
  const items = toc?.filter((item) => item.depth <= 2) ?? [];

  return (
    <>
      <Link
        href={page.url}
        onClick={markOpening}
        aria-current={active ? "page" : undefined}
        className="block rounded-md py-1 text-sm text-subtle outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 aria-[current=page]:font-medium aria-[current=page]:text-foreground"
      >
        {page.name}
      </Link>
      {active && items.length > 1 && (
        <div className="xl:hidden">
          <AnchorProvider toc={items} single>
            <Toc items={items} />
          </AnchorProvider>
        </div>
      )}
    </>
  );
}

function Toc({ items }: { items: TableOfContents }) {
  const active = useActiveAnchor();
  if (items.length < 2) {
    return null;
  }

  return (
    <ul className="mt-0.5 mb-2 ms-1 flex flex-col border-s border-foreground/10">
      {items.map((item) => {
        const current = active === item.url.slice(1);
        return (
          <li key={item.url}>
            <a
              href={item.url}
              aria-current={current ? "location" : undefined}
              className={cn(
                "relative -ms-px block border-s py-[3px] ps-3 text-[13px] leading-5 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/30",
                current
                  ? "border-brand text-brand"
                  : "border-transparent text-subtle hover:text-foreground",
              )}
            >
              {item.title}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export { Sidebar };

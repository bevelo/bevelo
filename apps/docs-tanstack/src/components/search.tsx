"use client";

// Ported from the reference docs' search.tsx. The kit's compound Dialog owns
// the modal, the layer and the dismissal; the command list is this file's own
// markup with the reference's classes, because the kit's Command is a
// data-driven component with a different contract than the reference's parts.
// The panel's box itself is styled in global.css through [data-chrome="search"],
// the same discrimination the reference's className gave it.

import { Dialog, DialogContent } from "@ui-kit/react";
import { createSearchIndex, type SearchPage, searchIndex } from "@/lib/search";
import { type Framework, isFramework } from "@/lib/framework-meta";
import { useReaderFramework, useSection } from "@/components/site-preferences";
import { docsUrls } from "@/generated/docs-urls";
import { usePathname, useRouter } from "fumadocs-core/framework";
import { SearchIcon } from "lucide-react";
import * as React from "react";

function Highlighted({ text }: { text: string }) {
  return text.split(/(<mark>.*?<\/mark>|`[^`]+`)/).map((part, index) => {
    if (part.startsWith("<mark>")) {
      return (
        <mark key={index} className="bg-transparent font-medium text-foreground">
          {part.slice(6, -7)}
        </mark>
      );
    }
    if (part.startsWith("`")) {
      return (
        <code key={index} className="font-mono text-[0.9em]">
          <Highlighted text={part.slice(1, -1)} />
        </code>
      );
    }
    return part;
  });
}

// The dialog's open value lives outside React's tree so the header's trigger
// and the mobile header's can both reach it, like the reference's module store.
let searchOpen = false;
const searchListeners = new Set<() => void>();

function setSearchOpen(next: boolean) {
  if (next === searchOpen) {
    return;
  }
  searchOpen = next;
  searchListeners.forEach((listener) => listener());
}

function subscribeSearch(listener: () => void) {
  searchListeners.add(listener);
  return () => searchListeners.delete(listener);
}

function useSearchOpen() {
  return React.useSyncExternalStore(subscribeSearch, () => searchOpen, () => false);
}

const indexes = new Map<Framework, Promise<ReturnType<typeof createSearchIndex>>>();

function loadIndex(framework: Framework) {
  let index = indexes.get(framework);
  if (!index) {
    index = fetch(`/api/search/${framework}`).then(async (response) => {
      if (!response.ok) {
        throw new Error(`Search index responded ${response.status}`);
      }
      return createSearchIndex((await response.json()) as SearchPage[]);
    });
    index.catch(() => indexes.delete(framework));
    indexes.set(framework, index);
  }
  return index;
}

function useSearchIndex(framework: Framework, enabled: boolean) {
  const [loaded, setLoaded] = React.useState<{
    framework: Framework;
    index?: Awaited<ReturnType<typeof loadIndex>>;
    error?: unknown;
  }>();
  React.useEffect(() => {
    if (!enabled) {
      return;
    }
    let current = true;
    loadIndex(framework).then(
      (index) => current && setLoaded({ framework, index }),
      (error: unknown) => current && setLoaded({ framework, error }),
    );
    return () => {
      current = false;
    };
  }, [framework, enabled]);
  return loaded?.framework === framework ? loaded : undefined;
}

function SearchTrigger({
  label = "Search",
  shortcut,
  icon = true,
  grow,
  className,
}: {
  label?: string;
  shortcut?: boolean;
  icon?: boolean;
  grow?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => setSearchOpen(true)}
      data-press={grow ? "grow" : undefined}
      aria-label={label}
      className={
        className ??
        "flex h-8 w-full items-center gap-2 rounded-2xl px-3 text-sm text-subtle outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
      }
    >
      {icon && <SearchIcon className="size-4 shrink-0" />}
      <span>{label}</span>
      {shortcut && (
        <kbd className="ms-auto hidden rounded-md border border-foreground/15 px-1.5 py-0.5 font-mono text-[11px] text-subtle sm:block">
          ⌘K
        </kbd>
      )}
    </button>
  );
}

type Result = { id: string; type: "page" | "heading" | "text"; content: string; url: string };

const optionClass =
  "flex min-h-8 w-full cursor-default items-center gap-2.5 rounded-[calc(var(--radius-3xl)-0.375rem)] px-2.5 py-1.5 text-start outline-none select-none data-[highlighted]:bg-foreground/5";

function Search() {
  const open = useSearchOpen();
  const section = useSection();
  const preferredFramework = useReaderFramework();
  const pathname = usePathname();
  const router = useRouter();

  const [search, setSearch] = React.useState("");
  const [active, setActive] = React.useState(0);
  React.useEffect(() => {
    if (!open) {
      setSearch("");
      setActive(0);
    }
  }, [open]);

  // mod+k opens the dialog from anywhere, like the reference's DialogShortcut.
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const framework = section && isFramework(section) ? section : preferredFramework;
  const loaded = useSearchIndex(framework, open);
  const searching = search !== "" && !loaded;
  const results = React.useMemo<Result[]>(
    () => (loaded?.index ? (searchIndex(loaded.index, search) as Result[]) : []),
    [loaded, search],
  );

  // The empty state's page list comes from the index itself once it lands -
  // its page entries carry real titles - and falls back to the url list while
  // it loads or when the section is not a docs section.
  const sectionFirst = pathname.split("/")[2] ?? "";
  const inDocs =
    pathname === "/docs" ||
    isFramework(sectionFirst) ||
    ["core", "agents", "guides"].includes(sectionFirst);
  const indexPages = React.useMemo(() => {
    if (!loaded?.index || !inDocs) {
      return undefined;
    }
    const seen = new Set<string>();
    return loaded.index
      .map((entries) => entries[0])
      .filter((entry) => entry !== undefined && entry.type === "page" && !seen.has(entry.url) && seen.add(entry.url))
      .slice(0, 30)
      .map((entry) => ({ name: entry!.content, url: entry!.url }));
  }, [loaded, inDocs]);
  const fallbackPages = React.useMemo(() => {
    if (!inDocs) {
      return [];
    }
    const prefix =
      pathname === "/docs"
        ? "/docs"
        : `/docs/${sectionFirst}`;
    return docsUrls
      .filter((url) => url === prefix || url.startsWith(prefix + "/"))
      .slice(0, 30)
      .map((url) => ({
        name: url === "/docs" ? "Docs" : url.slice(url.lastIndexOf("/") + 1).replaceAll("-", " "),
        url,
      }));
  }, [inDocs, pathname, sectionFirst]);
  const defaultPages = indexPages ?? fallbackPages;

  const go = (url: string) => {
    setSearchOpen(false);
    void router.push(url);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => Math.min(value + 1, (search !== "" ? results.length : defaultPages.length) - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => Math.max(value - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = search !== "" ? results[active]?.url : defaultPages[active]?.url;
      if (target) {
        go(target);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={setSearchOpen} initialFocus="first">
      <DialogContent label="Search the docs">
        <div
          data-chrome="search"
          className="flex min-h-0 flex-1 flex-col text-sm text-popover-foreground max-lg:text-lg"
          onKeyDown={onKeyDown}
        >
          <div className="flex items-center border-b border-border/60 px-4">
            <input
              aria-label="Search the docs"
              placeholder="Search the docs"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setActive(0);
              }}
              className="h-12 w-full min-w-0 bg-transparent text-sm outline-none pointer-coarse:text-base placeholder:text-subtle max-lg:text-xl"
            />
          </div>
          <div
            role="listbox"
            aria-label="Results"
            aria-busy={searching || undefined}
            className="min-h-0 flex-1 scroll-py-1.5 overflow-y-auto overscroll-contain p-1.5 transition-opacity aria-busy:opacity-60"
          >
            {searching ? (
              <p className="py-10 text-center text-sm text-subtle">Searching…</p>
            ) : search ? (
              results.length === 0 ? (
                <p className="py-10 text-center text-sm text-subtle">
                  {loaded?.error
                    ? "Search isn’t available right now."
                    : `Nothing found for “${search}”.`}
                </p>
              ) : (
                results.map((result, index) => (
                  <button
                    key={result.id}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    data-highlighted={index === active ? "" : undefined}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(result.url)}
                    className={optionClass + " " + (result.type === "page" ? "" : "ps-6 text-subtle")}
                  >
                    <span className="line-clamp-1">
                      <Highlighted text={result.content} />
                    </span>
                  </button>
                ))
              )
            ) : (
              <div>
                <div className="px-2.5 pt-2 pb-1 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                  Pages
                </div>
                {defaultPages.map((page, index) => (
                  <button
                    key={page.url}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    data-highlighted={index === active ? "" : undefined}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(page.url)}
                    className={optionClass}
                  >
                    {page.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { Search, SearchTrigger, setSearchOpen, useSearchOpen };

"use client";

// Ported from the reference docs' search.tsx. The kit's compound Dialog owns
// the modal, the layer and the dismissal; the command list is this file's own
// markup with the reference's classes, because the kit's Command is a
// data-driven component with a different contract than the reference's parts.
// The panel's box itself is styled in global.css through [data-chrome="search"],
// the same discrimination the reference's className gave it.

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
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

function Search() {
  const open = useSearchOpen();
  const section = useSection();
  const preferredFramework = useReaderFramework();
  const pathname = usePathname();
  const router = useRouter();

  const [search, setSearch] = React.useState("");
  React.useEffect(() => {
    if (!open) {
      setSearch("");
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

  return (
    <div className="contents">
      <Dialog data-chrome="search" open={open} onOpenChange={setSearchOpen}>
        <DialogContent
          instant
          initialFocus="first"
          backdropClassName="hidden"
          className="max-w-[37rem] max-lg:top-14 max-lg:bottom-0 max-lg:left-0 max-lg:max-h-none max-lg:w-full max-lg:max-w-none max-lg:translate-x-0 max-lg:bg-canvas max-lg:text-lg max-lg:shadow-none max-lg:ring-0"
        >
          <DialogTitle className="sr-only">Search the docs</DialogTitle>
          <Command
            filter={false}
            query={search}
            onQueryChange={setSearch}
            onAction={(value) => {
              const url = results.find((result) => result.id === value)?.url ?? value;
              go(url);
            }}
            className="flex min-h-0 flex-1 flex-col max-lg:px-3"
          >
            <CommandInput
              aria-label="Search the docs"
              placeholder="Search the docs"
              className="max-lg:text-xl!"
            />
            <CommandEmpty>
              {searching
                ? "Searching..."
                : loaded?.error
                  ? "Search isn't available right now."
                  : search && `Nothing found for "${search}".`}
            </CommandEmpty>
            <CommandList aria-busy={searching || undefined}>
              {search ? (
                results.map((result) => (
                  <CommandItem
                    key={result.id}
                    value={result.id}
                    label={result.content.replace(/<\/?mark>|`/g, "")}
                    className={result.type === "page" ? "" : "ps-6 text-subtle"}
                  >
                    <span className="line-clamp-1">
                      <Highlighted text={result.content} />
                    </span>
                  </CommandItem>
                ))
              ) : (
                <CommandGroup>
                  <CommandGroupLabel>Pages</CommandGroupLabel>
                  {defaultPages.map((page) => (
                    <CommandItem
                      key={page.url}
                      value={page.url}
                      label={page.name}
                    >
                      {page.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export { Search, SearchTrigger, setSearchOpen, useSearchOpen };

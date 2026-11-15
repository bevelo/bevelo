"use client";

import { useSearchContext } from "fumadocs-ui/contexts/search";

/**
 * The search field in the top bar. It is a button, not an input: fumadocs owns
 * the dialog, the index and the keyboard shortcut, so this only opens it.
 */
export function SiteSearch() {
  const { enabled, setOpenSearch } = useSearchContext();
  if (!enabled) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => setOpenSearch(true)}
      className="site-search"
      aria-label="Search the docs"
    >
      <span>Search the docs</span>
    </button>
  );
}

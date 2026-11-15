import type { ComponentDoc } from "@ui-kit/examples";
import { guides, guideHeadings, guideText } from "../content/guides";

/**
 * The site's search: one index built from the registry and the guides, and the
 * scoring that ranks it.
 *
 * Ported from the reference docs' lib/search.ts
 * (/Users/milo/work/ui-sdk-repo/apps/docs/lib/search.ts) line for line: the
 * same page/heading/text weights, the same "every term must appear", the same
 * best-entry-per-page ranking, the same heading de-duplication, and the same
 * mark wrapping in the returned snippets. What differs is only where the index
 * comes from — that app built it from parsed MDX pages, this one from the
 * examples registry and the guide modules — and that the search runs in the
 * browser rather than behind a route.
 *
 * The algorithm is pure so it can be reasoned about without a DOM: give it pages
 * and a query and it returns ranked results. The reference app unit-tests it
 * with vitest; this app has no test runner (apps/docs declares no test script),
 * so the ranking is asserted in the browser instead.
 */

/** One page of the site, as the index sees it. */
export interface SearchPage {
  readonly url: string;
  readonly title: string;
  readonly headings: readonly { readonly id: string; readonly content: string }[];
  readonly contents: readonly { readonly heading?: string; readonly content: string }[];
}

/** One result: what matched, where it is, and the snippet with its marks. */
export interface SearchResult {
  readonly id: string;
  readonly type: "page" | "heading" | "text";
  readonly content: string;
  readonly url: string;
}

const weights = { page: 30, heading: 20, text: 10 } as const;

interface IndexEntry {
  readonly type: "page" | "heading" | "text";
  readonly content: string;
  readonly url: string;
  readonly lower: string;
}

/**
 * A part's own heading repeats under more than one page section and often
 * matches the page title, so a page shows each heading text once.
 */
function uniqueHeadings(page: SearchPage): readonly { id: string; content: string }[] {
  const seen = new Set([page.title]);
  return page.headings.filter((heading) => !seen.has(heading.content) && seen.add(heading.content));
}

/** The index: one entry list per page, each entry marked with what kind of thing it is. */
export function createSearchIndex(pages: readonly SearchPage[]): IndexEntry[][] {
  return pages.map((page) =>
    [
      { type: "page" as const, content: page.title, url: page.url },
      ...uniqueHeadings(page).map((heading) => ({
        type: "heading" as const,
        content: heading.content,
        url: page.url + "#" + heading.id,
      })),
      ...page.contents.map((item) => ({
        type: "text" as const,
        content: item.content,
        url: item.heading === undefined ? page.url : page.url + "#" + item.heading,
      })),
    ].map((entry) => ({ ...entry, lower: entry.content.toLowerCase() })),
  );
}

/** The index's entry type, for a caller that wants to reuse one page's entries. */
export type IndexedPage = IndexEntry[];

const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/**
 * Every term has to appear in an entry. Pages rank by their best entry: a title
 * over a heading over text, and a match at the start of a word first.
 */
export function searchIndex(
  index: readonly IndexedPage[],
  query: string,
  limit = 40,
): SearchResult[] {
  const terms = [...new Set(query.toLowerCase().split(/\s+/u).filter(Boolean))];
  if (terms.length === 0) {
    return [];
  }
  const phrase = terms.join(" ");
  const first = terms[0] ?? "";
  const wordStart = new RegExp("(^|[^a-z0-9])" + escapePattern(first), "u");
  const highlight = new RegExp("(" + terms.map(escapePattern).join("|") + ")", "giu");

  const score = (entry: IndexEntry): number => {
    const bonus =
      entry.lower === phrase
        ? 8
        : entry.lower.startsWith(first)
          ? 5
          : wordStart.test(entry.lower)
            ? 2
            : 0;
    return weights[entry.type] + bonus;
  };

  const ranked = index
    .map((entries) => {
      const hits = entries.filter((entry) => terms.every((term) => entry.lower.includes(term)));
      return { entries, hits, best: Math.max(0, ...hits.map(score)) };
    })
    .filter((page) => page.hits.length > 0)
    .sort((a, b) => b.best - a.best);

  const results: SearchResult[] = [];
  for (const { entries, hits } of ranked) {
    const page = entries[0];
    if (page === undefined) {
      continue;
    }
    const shown = [page, ...hits.filter((hit) => hit.type !== "page").slice(0, 7)];
    for (const [position, entry] of shown.entries()) {
      if (results.length >= limit) {
        return results;
      }
      results.push({
        id: page.url + ":" + position,
        type: entry.type,
        content: entry.content.replace(highlight, "<mark>$1</mark>"),
        url: entry.url,
      });
    }
  }
  return results;
}

/** A page the site reaches that is not a component or a guide, like the Tokens page. */
export interface StaticPage {
  readonly url: string;
  readonly title: string;
  readonly summary: string;
}

/**
 * The index the app builds: every component (its title, the example headings,
 * the keyboard and notes headings, and the prose under them), every guide (its
 * headings and paragraphs), and the reference pages.
 *
 * The content is the same text the page renders, so a search hit cannot quote a
 * sentence the reader will not find.
 */
export function siteSearchPages(
  components: readonly ComponentDoc[],
  staticPages: readonly StaticPage[],
): SearchPage[] {
  return [
    ...components.map((doc) => ({
      url: "#" + doc.name,
      title: doc.title,
      headings: [
        ...doc.examples.map((example) => ({ id: example.id, content: example.title })),
        ...(doc.keyboard === undefined ? [] : [{ id: "keyboard", content: "Keyboard" }]),
        ...(doc.notes === undefined ? [] : [{ id: "notes", content: "Notes" }]),
      ],
      contents: [
        { content: doc.description },
        ...doc.examples.map((example) => ({ heading: example.id, content: example.description })),
        ...(doc.keyboard ?? []).map((entry) => ({
          heading: "keyboard",
          content: entry.keys + " " + entry.does,
        })),
        ...(doc.notes ?? []).map((note) => ({ heading: "notes", content: note })),
      ],
    })),
    ...guides.map((guide) => ({
      url: "#guides/" + guide.slug,
      title: guide.title,
      headings: guideHeadings(guide).map((heading) => ({ id: heading.id, content: heading.text })),
      contents: guideText(guide).map((content) => ({ content })),
    })),
    ...staticPages.map((page) => ({
      url: page.url,
      title: page.title,
      headings: [],
      contents: [{ content: page.summary }],
    })),
  ];
}

/**
 * The component a result belongs to, so the sidebar can put it first. A guide
 * or a reference page answers undefined: it is not a component and has no place
 * in the component list.
 */
export function componentOfUrl(
  components: readonly ComponentDoc[],
  url: string,
): string | undefined {
  const route = url.replace(/^#/u, "").split("#")[0] ?? "";
  return components.find((doc) => doc.name === route)?.name;
}

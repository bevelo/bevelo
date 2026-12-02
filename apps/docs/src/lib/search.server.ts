import { referenceRows } from "@/lib/props";
import { registryComponent } from "@/lib/registry";
import type { RegistryComponent } from "@/lib/registry";
import { source } from "@/lib/source";
import type { StructuredData, StructuredDataContent } from "fumadocs-core/mdx-plugins/remark-structure";
import { createFromSource } from "fumadocs-core/search/server";

// The Next app's api/search/route.ts, which was itself ported from the Vite app.
// The index is built from the same source the pages render, so a page is
// searchable as soon as it exists.
//
// A component page's Markdown is mostly component invocations
// (<ComponentExample ... />, <PropsTable ... />), which the default indexer reads as
// text. Its real content - every example's description, its keyboard rows, its
// notes and its props - lives in the registry, so this buildIndex composes the
// index for those pages from the registry and drops the markers. Everything else
// is indexed as written.
//
// It is a ".server" module so the indexer and its tokenizer stay out of the
// browser bundle: the route that serves it is a server handler, and the client
// only ever fetches the JSON.

/** A block of Markdown that is just a component invocation. */
const COMPONENT_MARKER = /^\s*<[A-Z]/;

/** A component page's searchable content, from the same data the page renders. */
function componentContents(doc: RegistryComponent): StructuredDataContent[] {
  const contents: StructuredDataContent[] = [];
  for (const example of doc.examples) {
    contents.push({ heading: example.title, content: example.description });
  }
  for (const entry of doc.keyboard ?? []) {
    contents.push({ heading: "Keyboard", content: entry.keys + ": " + entry.does });
  }
  for (const note of doc.notes ?? []) {
    contents.push({ heading: "Notes", content: note });
  }
  const rows = referenceRows(doc.name);
  if (rows.length > 0) {
    contents.push({
      heading: "API",
      content: rows
        .map(
          (row) =>
            row.name +
            " (" +
            row.kind +
            ", default " +
            row.initial +
            ")" +
            (row.choices === undefined ? "" : " one of " + row.choices.join(", ")),
        )
        .join(". "),
    });
  }
  return contents;
}

// Component docs live once per framework, but their prose is generated from
// the same shared source - indexing all five would return five identical
// "Button" hits. The shared /docs/components pages redirect to React's, so the
// index keeps only the React component pages and drops every other copy.
const SKIP_URL = /^\/docs\/(components(\/|$)|vue\/components\/|svelte\/components\/|solid\/components\/|web-components\/components\/)/;

const searchSource = {
  ...source,
  getPages: () => source.getPages().filter((page) => !SKIP_URL.test(page.url)),
};

const search = createFromSource(searchSource, {
  async buildIndex(page) {
    const data: StructuredData = await page.data.structuredData();
    const prefix = "/docs/react/components/";
    const name = page.url.startsWith(prefix) ? page.url.slice(prefix.length) : undefined;
    const doc = name === undefined || name.includes("/") ? undefined : registryComponent(name);
    return {
      id: page.url,
      title: page.data.title,
      ...(page.data.description === undefined ? {} : { description: page.data.description }),
      url: page.url,
      structuredData: {
        headings: data.headings,
        contents:
          doc === undefined
            ? data.contents.filter((entry) => !COMPONENT_MARKER.test(entry.content))
            : componentContents(doc),
      },
    };
  },
});

/** The /api/search response for one request; the route only forwards it. */
export function searchResponse(request: Request): Response | Promise<Response> {
  return search.GET(request);
}

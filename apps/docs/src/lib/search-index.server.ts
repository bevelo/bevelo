import { source } from "@/lib/source";
import type { SearchPage } from "@/lib/search";

// The search index one framework's dialog fetches: the pages under
// /docs/<framework>/ plus every shared section's pages, in the reference's
// SearchPage shape. A ".server" module like search.server.ts, so the content
// collection never reaches the browser through this path.
async function searchPages(framework: string): Promise<SearchPage[]> {
  const pages = source
    .getPages()
    .filter((page) => {
      const first = page.url.split("/")[2] ?? "";
      return first === framework || !/^(react|vue|svelte|solid|web-components)$/.test(first);
    });
  return Promise.all(
    pages.map(async (page) => {
      const loaded = await page.data.load();
      return {
        url: page.url,
        title: page.data.title,
        headings: loaded.toc.map((item) => ({
          id: item.url.replace(/^#/, ""),
          content: String(item.title),
        })),
        contents: (loaded.structuredData?.contents ?? []).map((item) =>
          item.heading === undefined
            ? { content: String(item.content) }
            : { heading: String(item.heading), content: String(item.content) },
        ),
      };
    }),
  );
}

export { searchPages };

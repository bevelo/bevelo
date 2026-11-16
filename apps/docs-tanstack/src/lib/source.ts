import { loader } from "fumadocs-core/source";
import { defineDocs } from "fumadocs-mdx/macro";

// The macro compiles src/content/docs at build time (fumadocs-mdx/vite transforms
// this module's defineDocs call in place, where fumadocs-mdx/next did it through
// Next's loader), so every page is a file the reader can edit, and the sidebar,
// search index and page tree all come from the same collection.
const docs = defineDocs({ dir: "src/content/docs" });

/** Every page under /docs. */
export const source = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
});

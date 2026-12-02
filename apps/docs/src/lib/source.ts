// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The subpath, not the mdx-plugins index: the index also re-exports
// remark-image, which reads node:url and cannot run in the browser this
// module reaches through docs-page.
import { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins/rehype-code";
import { loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { remarkInclude } from "fumadocs-core/mdx-plugins/remark-include";
import { applyMdxPreset } from "fumadocs-mdx/config";
import { defineDocs } from "fumadocs-mdx/macro";
import { highlightLines } from "./highlight-lines";
import { plainTokens } from "./plain-tokens";
import { remarkInstall } from "./remark-install";
import { textBlocks } from "./text-blocks";

// The macro compiles src/content/docs at build time (fumadocs-mdx/vite transforms
// this module's defineDocs call in place), so every page is a file the reader can edit, and the sidebar,
// search index and page tree all come from the same collection.
//
// mdxOptions: install blocks become package-manager
// tabs, code fences get line highlighting and text-block marks, and the GitHub
// themes are the ones global.css's code frame was written against.
const docs = defineDocs({
  dir: "src/content/docs",
  docs: {
    async: true,
    // A changelog post's date is a quoted string, like "2026-11-05", so YAML keeps it text.
    schema: pageSchema.extend({ date: pageSchema.shape.title.optional() }),
    // The default GitHub themes' comments and strings miss 4.5:1 on our code frames.
    mdxOptions: applyMdxPreset({
      rehypeCodeOptions: {
        themes: { light: "github-light-default", dark: "github-dark-default" },
        // Fumadocs' own, for `// [!code highlight]`, `[!code ++]`, `[!code word:x]` and `[!code focus]`.
        transformers: [
          ...(rehypeCodeDefaultOptions.transformers ?? []),
          highlightLines,
          textBlocks,
          plainTokens,
        ],
      },
      remarkPlugins: (plugins) => [remarkInclude, remarkInstall, ...plugins],
      remarkNpmOptions: { persist: { id: "package-manager" } },
    }),
  },
  meta: { schema: metaSchema },
});

/** Every page under /docs. */
export const source = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin()],
});

import { createMDX } from "fumadocs-mdx/next";
import path from "node:path";

// The macro API compiles src/content/docs at build time, so a page is a file and
// nothing has to be registered by hand.
const withMDX = createMDX();

/** @type {import("next").NextConfig} */
const config = {
  reactStrictMode: true,
  // Rendering every example's markup for 61 component pages passes Next's
  // 60-second default on a busy machine, which fails the whole build.
  staticPageGenerationTimeout: 300,
  // The workspace packages ship TypeScript source, not a build artefact.
  transpilePackages: [
    "@ui-kit/core",
    "@ui-kit/examples",
    "@ui-kit/icons",
    "@ui-kit/react",
  ],
  turbopack: { root: path.resolve(import.meta.dirname, "../..") },
  async rewrites() {
    // Every page as Markdown at its own URL plus ".md", like
    // /docs/components/button.md. The route handler lives at /md so it does not
    // fight the docs page for the same path; afterFiles runs before the
    // catch-all page matches the ".md" segment.
    return {
      afterFiles: [
        { source: "/docs.md", destination: "/md" },
        { source: "/docs/:path*.md", destination: "/md/:path*" },
      ],
    };
  },
};

export default withMDX(config);

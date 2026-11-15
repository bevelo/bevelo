import { compileMdx, docsScope, textOf } from "../lib/mdx";
import type { CompiledMdx, MdxBlock, MdxHeading, MdxScope } from "../lib/mdx";

/**
 * The written guides: the parts of the documentation that cannot be derived
 * from the registry, because they are decisions rather than facts about one
 * component.
 *
 * Each guide is an .mdx document next to this file (getting-started.mdx and so
 * on), compiled at build time by lib/mdx.ts — the same compiler the Authoring
 * page describes and the same one check-mdx.mjs runs. This module is the guide
 * manifest: it reads the .mdx sources, compiles them against the docs scope, and
 * gives the app one ordered list.
 *
 * The prose and the slugs are the ones the previous markdown version had, so
 * llms.txt and every existing link still resolve. Frontmatter carries what the
 * app needs to place a guide (title, summary, reading order); the filename is
 * the slug, because it is what a URL already says.
 *
 * Each guide is data, not a page, so the nav, the routes, the search index and
 * the previous/next links all read one list and cannot disagree about what
 * exists.
 */

/** One guide: frontmatter, its compiled blocks, and the derived lookups. */
export interface Guide {
  /** URL fragment after #guides/. Stable: it is what llms.txt links to. */
  readonly slug: string;
  readonly title: string;
  /** One line for the nav and the list, no marketing. */
  readonly summary: string;
  /** The compiled document: frontmatter, block tree and headings. */
  readonly compiled: CompiledMdx;
}

interface RawModuleGlob {
  glob(
    pattern: string,
    options: { query: string; import: string; eager: true },
  ): Record<string, string>;
}

// Raw .mdx text is read at build time by Vite, the same way sources.ts reads
// the examples. The cast is on import.meta because this app's tsconfig does not
// pull Vite's ambient client types (see sources.ts for the same note). The call
// itself must stay a direct import.meta.glob: the transform is syntactic.
const rawSources = (import.meta as ImportMeta & RawModuleGlob).glob("./*.mdx", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The file's base name without its extension: getting-started.mdx -> getting-started. */
function fileSlug(path: string): string {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return file.endsWith(".mdx") ? file.slice(0, -".mdx".length) : file;
}

function requiredFrontmatter(compiled: CompiledMdx, key: string, path: string): string {
  const value = compiled.frontmatter[key];
  if (value === undefined || value.trim() === "") {
    throw new Error(path + ": frontmatter needs a non-empty " + key + " field");
  }
  return value;
}

function compileGuides(): Guide[] {
  const found: { guide: Guide; order: number; path: string }[] = [];

  for (const [path, source] of Object.entries(rawSources)) {
    const compiled = compileOne(source, path);
    // Only documents that say where they sit in the reading order are guides;
    // content/*.mdx also holds standalone pages (the Authoring page).
    const orderText = compiled.frontmatter.order;
    if (orderText === undefined) {
      continue;
    }
    const order = Number(orderText);
    if (!Number.isFinite(order)) {
      throw new Error(path + ": frontmatter order must be a number, got " + JSON.stringify(orderText));
    }
    found.push({
      path,
      order,
      guide: {
        slug: fileSlug(path),
        title: requiredFrontmatter(compiled, "title", path),
        summary: requiredFrontmatter(compiled, "summary", path),
        compiled,
      },
    });
  }

  found.sort((a, b) => a.order - b.order);
  for (let at = 1; at < found.length; at += 1) {
    if (found[at]?.order === found[at - 1]?.order) {
      throw new Error(
        (found[at]?.path ?? "") +
          ": duplicate reading order " +
          String(found[at]?.order) +
          " (also " +
          (found[at - 1]?.path ?? "") +
          ")",
      );
    }
  }
  return found.map((entry) => entry.guide);
}

/**
 * Compile one .mdx, adding the file name to a compiler error. check-mdx.mjs
 * already prints file:line:column; the app's build path has no such wrapper, so
 * the module fails with the same information rather than a bare message.
 */
function compileOne(source: string, path: string): CompiledMdx {
  try {
    return compileMdx(source, docsScope as MdxScope);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "line" in error &&
      "column" in error &&
      "reason" in error
    ) {
      const located = error as { line: number; column: number; reason: string };
      throw new Error(path + ":" + located.line + ":" + located.column + ": " + located.reason);
    }
    throw error;
  }
}

/** The guides, in reading order. The sidebar, the search index and llms.txt all read this list. */
export const guides: readonly Guide[] = compileGuides();

/** A guide's compiled blocks. */
export function guideBlocks(guide: Guide): readonly MdxBlock[] {
  return guide.compiled.blocks;
}

/** A guide's headings, for the table of contents. */
export function guideHeadings(guide: Guide): readonly MdxHeading[] {
  return guide.compiled.headings;
}

/** A guide's prose as plain lines, for the search index. */
export function guideText(guide: Guide): string[] {
  return textOf(guide.compiled.blocks);
}

/** One guide by its slug. */
export function guideBySlug(slug: string): Guide | undefined {
  return guides.find((guide) => guide.slug === slug);
}

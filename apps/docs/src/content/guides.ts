import { compileMdx, docsScope, textOf } from "../lib/mdx";
import type { CompiledMdx, MdxBlock, MdxHeading, MdxScope } from "../lib/mdx";
import { contentSources, onContentEdit, registerContentModules } from "../hmr";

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
 *
 * HMR: the compile stays here — it is this module's job, and the pages and the
 * search index read its result — but it is no longer the only compile. The raw
 * modules are handed to the dev-server boundary (hmr.ts) as they were read, and
 * an edited document is recompiled into the same list rather than into a new
 * module instance: the exported array is mutated in place, because the pages,
 * the search index and the router all hold this binding, and a second array
 * would only be the truth for whoever imported it last. In a production build
 * nothing calls the boundary, so the first compile is the only compile.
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

/** A file's base name: "./getting-started.mdx" -> "getting-started.mdx". */
function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** A file name without its extension: getting-started.mdx -> getting-started. */
function fileSlug(path: string): string {
  const file = fileName(path);
  return file.endsWith(".mdx") ? file.slice(0, -".mdx".length) : file;
}

/** Sources keyed by file name, which is the key a document has everywhere else. */
function byFileName(sources: Readonly<Record<string, string>>): Record<string, string> {
  const named: Record<string, string> = {};
  for (const [path, source] of Object.entries(sources)) {
    named[fileName(path)] = source;
  }
  return named;
}

// The boundary needs the same map the compiler reads: the raw modules, as read,
// exposed before anything is compiled (hmr.ts keeps them for the next edit).
const initialSources = byFileName(rawSources);
registerContentModules(initialSources);

function requiredFrontmatter(compiled: CompiledMdx, key: string, path: string): string {
  const value = compiled.frontmatter[key];
  if (value === undefined || value.trim() === "") {
    throw new Error(path + ": frontmatter needs a non-empty " + key + " field");
  }
  return value;
}

/**
 * Compile one source map into the list. The map is the whole content directory,
 * so a rebuild after an edit is the same function as the first compile; nothing
 * is kept between them that could disagree with a document.
 */
function compileGuides(sources: ReadonlyMap<string, string>): Guide[] {
  const found: { guide: Guide; order: number; path: string }[] = [];

  for (const [path, source] of sources) {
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

// The list every reader shares. It is mutated in place on a content edit (see
// recompile), so it is the same array before and after: the pages, the search
// index, the router's site index and llms.txt all read it through this binding.
const current: Guide[] = compileGuides(contentSources());

/** The guides, in reading order. The sidebar, the search index and llms.txt all read this list. */
export const guides: readonly Guide[] = current;

/**
 * Recompile the live list from the boundary's registry. Called by hmr.ts after
 * the edited document's text was replaced; the array is spliced rather than
 * reassigned so every importer sees the new list without being re-executed.
 */
function recompile(): void {
  const next = compileGuides(contentSources());
  current.splice(0, current.length, ...next);
}

// Only a dev server sends edits; in a production build or the prerenderer this
// listener never runs and the list is the one compiled above.
onContentEdit(recompile);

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

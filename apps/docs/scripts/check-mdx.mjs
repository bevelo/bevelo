#!/usr/bin/env node
/**
 * Compiles every .mdx in apps/docs/src/content with the real compiler and fails
 * on the first error, file:line:column included.
 *
 * The compiler is the one the site renders with (apps/docs/src/lib/mdx.ts), not
 * a copy: vite-plus/register installs the same TS transform the app builds
 * with, then this script imports the module. A document that builds is a
 * document the site can render, and a document that does not says where.
 *
 * Usage:
 *   node apps/docs/scripts/check-mdx.mjs                  # every content/*.mdx
 *   node apps/docs/scripts/check-mdx.mjs path/to/file.mdx # just the named files
 *
 * The summary counts files, blocks by kind, headings and component instances,
 * so a content change shows up in the output instead of only in the pages.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const repoRoot = resolve(appRoot, "..", "..");
const contentDir = join(appRoot, "src", "content");

// Registers the TS transform the apps build with, so lib/mdx.ts can be
// imported here exactly as the site imports it.
await import("vite-plus/register");
const mdxEntry = pathToFileURL(join(appRoot, "src", "lib", "mdx.ts")).href;
const { compileMdx, docsScope, MdxError } = await import(mdxEntry);

const requested = process.argv.slice(2).filter((argument) => !argument.startsWith("-"));
const files =
  requested.length > 0
    ? requested.map((argument) => resolve(process.cwd(), argument))
    : readdirSync(contentDir)
        .filter((name) => name.endsWith(".mdx"))
        .sort()
        .map((name) => join(contentDir, name));

if (files.length === 0) {
  console.error("check-mdx: no .mdx files found in " + relative(repoRoot, contentDir));
  process.exitCode = 1;
}

const kinds = new Map();
const componentsUsed = new Map();
let totalBlocks = 0;
let totalHeadings = 0;
let failures = 0;

function walk(blocks) {
  for (const block of blocks) {
    totalBlocks += 1;
    kinds.set(block.type, (kinds.get(block.type) ?? 0) + 1);
    if (block.type === "heading") {
      totalHeadings += 1;
    }
    if (block.type === "blockquote") {
      walk(block.blocks);
    }
    if (block.type === "component") {
      componentsUsed.set(block.name, (componentsUsed.get(block.name) ?? 0) + 1);
    }
  }
}

for (const file of files) {
  const label = relative(repoRoot, file) || file;
  if (!existsSync(file)) {
    failures += 1;
    console.error(label + ": file not found");
    continue;
  }
  try {
    const compiled = compileMdx(readFileSync(file, "utf8"), docsScope);
    const before = totalBlocks;
    walk(compiled.blocks);
    const title = compiled.frontmatter.title;
    const headingTexts = compiled.headings.map((heading) => heading.text).join(", ");
    console.log(
      label +
        ": " +
        compiled.blocks.length +
        " blocks, " +
        compiled.headings.length +
        " headings" +
        (title === undefined ? "" : " [" + title + "]"),
    );
    if (headingTexts !== "") {
      console.log("  headings: " + headingTexts);
    }
    void before;
  } catch (error) {
    failures += 1;
    if (error instanceof MdxError) {
      console.error(label + ":" + error.line + ":" + error.column + ": " + error.reason);
    } else {
      console.error(label + ": " + (error && error.stack ? error.stack : String(error)));
    }
  }
}

const kindSummary = [...kinds.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([kind, count]) => kind + " " + count)
  .join(", ");
const componentSummary = [...componentsUsed.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([name, count]) => name + " " + count)
  .join(", ");

if (failures > 0) {
  console.error(
    "check-mdx: " + failures + " of " + files.length + " file(s) failed; " + totalBlocks + " blocks compiled before the failure.",
  );
  process.exitCode = 1;
} else {
  console.log(
    "check-mdx: compiled " +
      files.length +
      " file(s), " +
      totalBlocks +
      " blocks (" +
      kindSummary +
      "), " +
      totalHeadings +
      " headings, " +
      (componentSummary === "" ? "no block components" : "block components: " + componentSummary) +
      ".",
  );
}

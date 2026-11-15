import { createElement } from "react";
import type { ComponentType, ReactNode } from "react";
import { components, examples } from "@ui-kit/examples";
import { slug } from "./markdown";

/**
 * The MDX compiler: a real pipeline for the subset this documentation authors in.
 *
 * The reference docs are MDX compiled by fumadocs, which is not in the offline
 * store (see docs/specs/mdx-pipeline.md). What is portable is the mechanism:
 * content is authored as .mdx, compiled to a block tree at build time, and
 * rendered by React. This module is that compiler, plus the docs scope (the
 * block components the content may use) and the renderer for the blocks it
 * produces.
 *
 * The subset is exactly what the Authoring page documents:
 *
 *   frontmatter, ATX headings, paragraphs, bullet and ordered lists,
 *   blockquotes, fenced code with a language, horizontal rules, GFM pipe
 *   tables; inline code, bold, italic and links; and one-line JSX block
 *   components whose props are quoted strings, brace expressions (JSON
 *   literals, or identifiers from the scope) or bare scope identifiers.
 *
 * Everything else is an error with the line and column it was found at. The
 * compiler never drops a construct silently: a setext heading, raw HTML, a
 * reference link, an image, a nested list or an unclosed inline marker throws
 * MdxError instead of being rendered as its literal text.
 *
 * Kept free of JSX on purpose: check-mdx.mjs loads this file through
 * vite-plus/register in plain Node, and the build validates content with the
 * same compiler the site renders with.
 */

const BACKTICK = "\u0060";

/** A run inside a line: text, or one of the four inline spans the content uses. */
export type MdxInline =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "code"; readonly text: string }
  | { readonly type: "strong"; readonly text: string }
  | { readonly type: "em"; readonly text: string }
  | { readonly type: "link"; readonly text: string; readonly href: string };

/** Column alignment a GFM table asks for, from the delimiter row's colons. */
export type MdxAlign = "left" | "center" | "right";

/** A block of the document, in reading order. */
export type MdxBlock =
  | {
      readonly type: "heading";
      readonly depth: 1 | 2 | 3 | 4 | 5 | 6;
      readonly text: string;
      readonly id: string;
    }
  | { readonly type: "paragraph"; readonly inline: readonly MdxInline[] }
  | {
      readonly type: "list";
      readonly ordered: boolean;
      readonly items: readonly (readonly MdxInline[])[];
    }
  | { readonly type: "blockquote"; readonly blocks: readonly MdxBlock[] }
  | { readonly type: "code"; readonly lang: string; readonly text: string }
  | { readonly type: "hr" }
  | {
      readonly type: "table";
      readonly head: readonly (readonly MdxInline[])[];
      readonly align: readonly (MdxAlign | null)[];
      readonly rows: readonly (readonly (readonly MdxInline[])[])[];
    }
  | {
      readonly type: "component";
      readonly name: string;
      /** The scope value the name resolved to: a React component. */
      readonly component: MdxComponent;
      readonly props: Readonly<Record<string, unknown>>;
      /** One-line children, parsed as inline markdown, when the tag had them. */
      readonly children?: readonly MdxInline[];
    };

/** A block component: anything the scope exposes for a tag name to resolve to. */
export type MdxComponent = ComponentType<Record<string, unknown>>;

/** A heading, for a table of contents. */
export interface MdxHeading {
  readonly id: string;
  readonly depth: number;
  readonly text: string;
}

/** Frontmatter, as data. key: value pairs between two --- lines, values as strings. */
export type MdxFrontmatter = Readonly<Record<string, string>>;

/** One compiled document. */
export interface CompiledMdx {
  readonly frontmatter: MdxFrontmatter;
  readonly blocks: readonly MdxBlock[];
  readonly headings: readonly MdxHeading[];
}

/** The scope map: component names and identifiers a document may resolve. */
export type MdxScope = Readonly<Record<string, unknown>>;

/**
 * Anything the compiler refuses. Carries the 1-based line and column so a
 * caller can print file:line:column: reason without re-deriving them, and so
 * the browser throws something a reader can act on.
 */
export class MdxError extends Error {
  /** The one-line reason, without the location. */
  readonly reason: string;
  readonly line: number;
  readonly column: number;

  constructor(reason: string, line: number, column: number) {
    super(reason + " (line " + line + ", column " + column + ")");
    this.name = "MdxError";
    this.reason = reason;
    this.line = line;
    this.column = column;
  }
}

/** One source line, with where its content starts in the file. */
interface SourceLine {
  readonly text: string;
  /** 1-based line in the original document. */
  readonly line: number;
  /** 1-based column of text[0] in the original document. */
  readonly column: number;
}

const headingPattern = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const bulletPattern = /^( {0,3})([-*+])[ \t]+(.*)$/;
const orderedPattern = /^( {0,3})(\d{1,9})[.)][ \t]+(.*)$/;
const fenceOpenPattern = /^ {0,3}(\u0060{3,})[ \t]*(.*)$/;
const fenceClosePattern = /^ {0,3}\u0060{3,}[ \t]*$/;
const hrPattern = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const blockquotePattern = /^ {0,3}>[ \t]?(.*)$/;
const setextPattern = /^ {0,3}=+[ \t]*$/;
const frontmatterLinePattern = /^([A-Za-z][A-Za-z0-9_-]*)[ \t]*:[ \t]*(.*)$/;

const isBlank = (text: string): boolean => text.trim() === "";

function leadingSpaces(text: string): number {
  return text.length - text.trimStart().length;
}

function describe(value: unknown): string {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "an array";
  }
  if (value === null) {
    return "null";
  }
  return typeof value;
}

/** A scope value is a component if React could create an element for it. */
function isComponent(value: unknown): value is MdxComponent {
  if (typeof value === "function") {
    return true;
  }
  return (
    typeof value === "object" && value !== null && "$$typeof" in (value as Record<string, unknown>)
  );
}

/**
 * Compile one document. The scope is the map every block component tag and
 * every bare identifier in a prop expression is resolved against; an unknown
 * name is an error rather than an empty element.
 */
export function compileMdx(source: string, scope: MdxScope): CompiledMdx {
  const normalized = source.replace(/\r\n?/gu, "\n");
  const lines = normalized.split("\n");
  const { frontmatter, firstBlockLine } = parseFrontmatter(lines);
  const body: SourceLine[] = lines
    .slice(firstBlockLine)
    .map((text, at) => ({ text, line: firstBlockLine + at + 1, column: 1 }));
  const blocks = parseBlocks(body, scope);
  return { frontmatter, blocks, headings: headingsOf(blocks) };
}

/** The document's headings, in order, for a table of contents. */
export function headingsOf(blocks: readonly MdxBlock[]): MdxHeading[] {
  return blocks.flatMap((block) =>
    block.type === "heading" ? [{ id: block.id, depth: block.depth, text: block.text }] : [],
  );
}

/** The document's prose as plain lines, for a search index. Code is left out. */
export function textOf(blocks: readonly MdxBlock[]): string[] {
  const inlineText = (inline: readonly MdxInline[]): string =>
    inline.map((run) => run.text).join("");
  return blocks.flatMap((block) => {
    switch (block.type) {
      case "paragraph":
        return [inlineText(block.inline)];
      case "list":
        return block.items.map(inlineText);
      case "blockquote":
        return textOf(block.blocks);
      case "table":
        return [
          block.head.map(inlineText).join(" "),
          ...block.rows.map((row) => row.map(inlineText).join(" ")),
        ];
      case "heading":
      case "code":
      case "hr":
      case "component":
        return [];
    }
  });
}

// ---------------------------------------------------------------------------
// Frontmatter
// ---------------------------------------------------------------------------

function parseFrontmatter(lines: readonly string[]): {
  frontmatter: MdxFrontmatter;
  firstBlockLine: number;
} {
  if ((lines[0] ?? "").trim() !== "---") {
    return { frontmatter: {}, firstBlockLine: 0 };
  }
  const values: Record<string, string> = {};
  let index = 1;
  while (index < lines.length) {
    const text = lines[index] ?? "";
    if (text.trim() === "---") {
      return { frontmatter: values, firstBlockLine: index + 1 };
    }
    if (isBlank(text)) {
      index += 1;
      continue;
    }
    const match = frontmatterLinePattern.exec(text);
    if (match === null) {
      throw new MdxError(
        "frontmatter lines must be key: value pairs",
        index + 1,
        leadingSpaces(text) + 1,
      );
    }
    const key = match[1] ?? "";
    if (Object.hasOwn(values, key)) {
      throw new MdxError(
        "duplicate frontmatter key " + JSON.stringify(key),
        index + 1,
        leadingSpaces(text) + 1,
      );
    }
    values[key] = unquote((match[2] ?? "").trim());
    index += 1;
  }
  throw new MdxError("frontmatter is not closed with a --- line", 1, 1);
}

function unquote(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

function parseBlocks(lines: readonly SourceLine[], scope: MdxScope): MdxBlock[] {
  const blocks: MdxBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const current = lines[index];
    if (current === undefined || isBlank(current.text)) {
      index += 1;
      continue;
    }

    const text = current.text;
    const indent = leadingSpaces(text);

    if (indent >= 4) {
      throw new MdxError(
        "indented code blocks are not supported; use a fenced block",
        current.line,
        indent + 1,
      );
    }

    if (fenceOpenPattern.test(text)) {
      index = parseFence(lines, index, blocks);
      continue;
    }

    const heading = headingPattern.exec(text);
    if (heading !== null) {
      const depth = (heading[1] ?? "#").length as 1 | 2 | 3 | 4 | 5 | 6;
      const value = (heading[2] ?? "").trim();
      if (value === "") {
        throw new MdxError("heading has no text", current.line, indent + 1);
      }
      blocks.push({ type: "heading", depth, text: value, id: slug(value) });
      index += 1;
      continue;
    }

    if (hrPattern.test(text)) {
      blocks.push({ type: "hr" });
      index += 1;
      continue;
    }

    if (blockquotePattern.test(text)) {
      index = parseBlockquote(lines, index, scope, blocks);
      continue;
    }

    if (isTableStart(lines, index)) {
      index = parseTable(lines, index, blocks);
      continue;
    }

    if (bulletPattern.test(text) || orderedPattern.test(text)) {
      index = parseList(lines, index, blocks);
      continue;
    }

    if (text.trimStart().startsWith("<")) {
      blocks.push(parseComponentLine(text, current, scope));
      index += 1;
      continue;
    }

    index = parseParagraph(lines, index, blocks);
  }

  return blocks;
}

function parseFence(lines: readonly SourceLine[], start: number, blocks: MdxBlock[]): number {
  const opening = lines[start];
  if (opening === undefined) {
    return start;
  }
  const match = fenceOpenPattern.exec(opening.text);
  if (match === null) {
    return start;
  }
  const marker = match[1] ?? BACKTICK;
  const info = (match[2] ?? "").trim();
  if (info !== "" && !/^[A-Za-z0-9_+.-]+$/u.test(info)) {
    throw new MdxError(
      "a fence's info string must be one language name",
      opening.line,
      opening.column + opening.text.indexOf(BACKTICK) + marker.length,
    );
  }
  const body: string[] = [];
  let index = start + 1;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    if (fenceClosePattern.test(line.text)) {
      blocks.push({ type: "code", lang: info, text: body.join("\n") });
      return index + 1;
    }
    body.push(line.text);
    index += 1;
  }
  throw new MdxError("fenced code is not closed", opening.line, opening.column);
}

function parseBlockquote(
  lines: readonly SourceLine[],
  start: number,
  scope: MdxScope,
  blocks: MdxBlock[],
): number {
  const inner: SourceLine[] = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    const match = blockquotePattern.exec(line.text);
    if (match === null) {
      break;
    }
    const content = match[1] ?? "";
    const column = line.column + line.text.length - content.length;
    inner.push({ text: content, line: line.line, column });
    index += 1;
  }
  const innerBlocks = parseBlocks(inner, scope);
  if (innerBlocks.length === 0) {
    throw new MdxError("blockquote has no content", lines[start]?.line ?? 1, 1);
  }
  blocks.push({ type: "blockquote", blocks: innerBlocks });
  return index;
}

function isTableStart(lines: readonly SourceLine[], index: number): boolean {
  const header = lines[index];
  const delimiter = lines[index + 1];
  if (header === undefined || delimiter === undefined) {
    return false;
  }
  if (!header.text.includes("|")) {
    return false;
  }
  return tableAlign(delimiter.text) !== undefined;
}

function tableAlign(text: string): MdxAlign[] | undefined {
  const trimmed = text.trim();
  if (trimmed === "" || !/^[|\s:-]+$/u.test(trimmed)) {
    return undefined;
  }
  let body = trimmed;
  if (body.startsWith("|")) {
    body = body.slice(1);
  }
  if (body.endsWith("|")) {
    body = body.slice(0, -1);
  }
  const cells = body.split("|").map((cell) => cell.trim());
  const align: MdxAlign[] = [];
  for (const cell of cells) {
    const match = /^(:?)(-{3,})(:?)$/u.exec(cell);
    if (match === null) {
      return undefined;
    }
    const left = (match[1] ?? "") !== "";
    const right = (match[3] ?? "") !== "";
    align.push(left && right ? "center" : right ? "right" : "left");
  }
  return align;
}

/**
 * Split a table row into cells, keeping the column each cell starts at so an
 * inline error points at the right character. A pipe inside a code span does
 * not split the row.
 */
function splitRow(line: SourceLine, label: string): { inline: MdxInline[] }[] {
  const text = line.text;
  const cells: { start: number; end: number }[] = [];
  let start = 0;
  let inCode = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at] ?? "";
    if (char === BACKTICK) {
      inCode = !inCode;
      continue;
    }
    if (char === "|" && !inCode) {
      cells.push({ start, end: at });
      start = at + 1;
    }
  }
  cells.push({ start, end: text.length });

  // Leading and trailing pipes are cell separators, not empty cells.
  if (cells.length > 0 && (cells[0]?.end ?? 0) === 0) {
    cells.shift();
  }
  if (cells.length > 0 && (cells[cells.length - 1]?.start ?? 0) === text.length) {
    cells.pop();
  }

  return cells.map((cell) => {
    const raw = text.slice(cell.start, cell.end);
    const trimStart = leadingSpaces(raw);
    const value = raw.trim();
    if (value === "") {
      throw new MdxError(label + " has an empty cell", line.line, line.column + cell.start + 1);
    }
    return { inline: parseInline(value, line.line, line.column + cell.start + trimStart) };
  });
}

function cells(count: number): string {
  return count === 1 ? "1 cell" : count + " cells";
}

function parseTable(lines: readonly SourceLine[], start: number, blocks: MdxBlock[]): number {
  const header = lines[start];
  const delimiter = lines[start + 1];
  if (header === undefined || delimiter === undefined) {
    return start;
  }
  const align = tableAlign(delimiter.text);
  if (align === undefined) {
    return start;
  }
  const head = splitRow(header, "table header").map((cell) => cell.inline);
  if (head.length !== align.length) {
    throw new MdxError(
      "table header has " + cells(head.length) + " but the delimiter row has " + cells(align.length),
      header.line,
      header.column,
    );
  }
  const rows: MdxInline[][][] = [];
  let index = start + 2;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined || isBlank(line.text) || !line.text.includes("|")) {
      break;
    }
    const row = splitRow(line, "table row").map((cell) => cell.inline);
    if (row.length !== head.length) {
      throw new MdxError(
        "table row has " + cells(row.length) + " but the header has " + cells(head.length),
        line.line,
        line.column,
      );
    }
    rows.push(row);
    index += 1;
  }
  if (rows.length === 0) {
    throw new MdxError("table has no rows", header.line, header.column);
  }
  blocks.push({ type: "table", head, align, rows });
  return index;
}

/** If the line is a list item, its kind, marker indent and content column. */
function listItem(
  text: string,
): { ordered: boolean; indent: number; content: string; column: number } | undefined {
  const bullet = bulletPattern.exec(text);
  if (bullet !== null) {
    const indent = (bullet[1] ?? "").length;
    return { ordered: false, indent, content: bullet[3] ?? "", column: indent + 2 };
  }
  const ordered = orderedPattern.exec(text);
  if (ordered !== null) {
    const indent = (ordered[1] ?? "").length;
    const marker = (ordered[2] ?? "").length + 1;
    return { ordered: true, indent, content: ordered[3] ?? "", column: indent + marker + 1 };
  }
  return undefined;
}

function parseList(lines: readonly SourceLine[], start: number, blocks: MdxBlock[]): number {
  const first = lines[start];
  const firstItem = first === undefined ? undefined : listItem(first.text);
  if (first === undefined || firstItem === undefined) {
    return start;
  }
  const orderedList = firstItem.ordered;
  const baseIndent = firstItem.indent;
  const items: MdxInline[][] = [];
  let index = start;
  let lastItem: SourceLine | undefined;

  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    if (isBlank(line.text)) {
      const next = lines[index + 1];
      const nextItem = next === undefined ? undefined : listItem(next.text);
      if (nextItem !== undefined && nextItem.ordered === orderedList) {
        index += 1;
        continue;
      }
      break;
    }
    const item = listItem(line.text);
    if (item === undefined || item.ordered !== orderedList) {
      break;
    }
    if (item.indent > baseIndent) {
      throw new MdxError("nested lists are not supported", line.line, item.indent + 1);
    }
    if (item.indent !== baseIndent) {
      throw new MdxError(
        "a list item must be indented like the first item of its list",
        line.line,
        item.indent + 1,
      );
    }
    const content = item.content.trim();
    if (content === "") {
      throw new MdxError("list item has no text", line.line, item.column);
    }
    items.push(parseInline(content, line.line, item.column + leadingSpaces(item.content)));
    lastItem = line;
    index += 1;
  }

  // A plain continuation line would be joined into the last item by markdown;
  // refusing it keeps the block tree honest instead of flattening the line.
  const next = lines[index];
  if (next !== undefined && !isBlank(next.text) && lastItem !== undefined) {
    const startsBlock =
      fenceOpenPattern.test(next.text) ||
      headingPattern.test(next.text) ||
      hrPattern.test(next.text) ||
      blockquotePattern.test(next.text) ||
      bulletPattern.test(next.text) ||
      orderedPattern.test(next.text) ||
      next.text.trimStart().startsWith("<") ||
      isTableStart(lines, index);
    if (!startsBlock) {
      throw new MdxError(
        "a list item cannot continue on the next line; separate the list with a blank line",
        next.line,
        leadingSpaces(next.text) + 1,
      );
    }
  }

  blocks.push({ type: "list", ordered: orderedList, items });
  return index;
}

function parseParagraph(
  lines: readonly SourceLine[],
  start: number,
  blocks: MdxBlock[],
): number {
  const collected: SourceLine[] = [];
  let index = start;

  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined || isBlank(line.text)) {
      break;
    }
    if (setextPattern.test(line.text)) {
      throw new MdxError(
        "setext headings are not supported; use an ATX heading",
        line.line,
        leadingSpaces(line.text) + 1,
      );
    }
    if (hrPattern.test(line.text)) {
      throw new MdxError(
        "a horizontal rule directly after a paragraph is ambiguous; put a blank line before it",
        line.line,
        leadingSpaces(line.text) + 1,
      );
    }
    if (
      collected.length > 0 &&
      (fenceOpenPattern.test(line.text) ||
        headingPattern.test(line.text) ||
        blockquotePattern.test(line.text) ||
        bulletPattern.test(line.text) ||
        orderedPattern.test(line.text) ||
        isTableStart(lines, index) ||
        line.text.trimStart().startsWith("<"))
    ) {
      break;
    }
    collected.push(line);
    index += 1;
  }

  const inline: MdxInline[] = [];
  for (const line of collected) {
    const indent = leadingSpaces(line.text);
    const value = line.text.trim();
    if (value === "") {
      continue;
    }
    if (inline.length > 0) {
      inline.push({ type: "text", text: " " });
    }
    inline.push(...parseInline(value, line.line, line.column + indent));
  }
  blocks.push({ type: "paragraph", inline });
  return index;
}

// ---------------------------------------------------------------------------
// Inline
// ---------------------------------------------------------------------------

function parseInline(text: string, line: number, column: number): MdxInline[] {
  const runs: MdxInline[] = [];
  let plain = "";
  let at = 0;

  const where = (offset: number): number => column + offset;
  const flush = (): void => {
    if (plain !== "") {
      runs.push({ type: "text", text: plain });
      plain = "";
    }
  };

  while (at < text.length) {
    const char = text[at] ?? "";
    const rest = text.slice(at);

    if (char === BACKTICK) {
      const close = text.indexOf(BACKTICK, at + 1);
      if (close === -1) {
        throw new MdxError("inline code is not closed", line, where(at));
      }
      const value = text.slice(at + 1, close);
      if (value === "") {
        throw new MdxError("inline code is empty", line, where(at));
      }
      flush();
      runs.push({ type: "code", text: value });
      at = close + 1;
      continue;
    }

    if (char === "*") {
      if (text.startsWith("**", at)) {
        const close = text.indexOf("**", at + 2);
        if (close === -1) {
          throw new MdxError("bold is not closed", line, where(at));
        }
        const value = text.slice(at + 2, close);
        if (value === "") {
          throw new MdxError("bold is empty", line, where(at));
        }
        assertPlainSpan(value, "bold", line, where(at + 2));
        flush();
        runs.push({ type: "strong", text: value });
        at = close + 2;
        continue;
      }
      const close = text.indexOf("*", at + 1);
      if (close === -1) {
        throw new MdxError("italic is not closed", line, where(at));
      }
      const value = text.slice(at + 1, close);
      if (value === "") {
        throw new MdxError("italic is empty", line, where(at));
      }
      assertPlainSpan(value, "italic", line, where(at + 1));
      flush();
      runs.push({ type: "em", text: value });
      at = close + 1;
      continue;
    }

    if (char === "!" && (text[at + 1] ?? "") === "[") {
      throw new MdxError("images are not supported", line, where(at));
    }

    if (char === "[") {
      if ((text[at + 1] ?? "") === "^") {
        throw new MdxError("footnotes are not supported", line, where(at));
      }
      const match = /^\[([^\]]*)\]\(([^)\s]+)\)/u.exec(rest);
      if (match !== null) {
        const label = match[1] ?? "";
        const href = match[2] ?? "";
        if (label === "") {
          throw new MdxError("link text is empty", line, where(at));
        }
        if (label.includes("*") || label.includes(BACKTICK) || label.includes("<")) {
          throw new MdxError("inline markup inside link text is not supported", line, where(at + 1));
        }
        flush();
        runs.push({ type: "link", text: label, href });
        at += match[0].length;
        continue;
      }
      if (rest.includes("](")) {
        throw new MdxError("malformed link; use [text](href) with no spaces", line, where(at));
      }
      // A bare bracket is prose, not a construct.
      plain += char;
      at += 1;
      continue;
    }

    if (char === "<") {
      throw new MdxError(
        "raw HTML and autolinks are not supported; use a block component or an inline code span",
        line,
        where(at),
      );
    }

    if (char === "~" && (text[at + 1] ?? "") === "~") {
      throw new MdxError("strikethrough is not supported", line, where(at));
    }

    if (char === "\\") {
      throw new MdxError("backslash escapes are not supported", line, where(at));
    }

    plain += char;
    at += 1;
  }

  flush();
  return runs;
}

function assertPlainSpan(value: string, kind: string, line: number, column: number): void {
  for (const marker of ["*", BACKTICK, "[", "<", "~"]) {
    const at = value.indexOf(marker);
    if (at !== -1) {
      throw new MdxError("inline markup inside " + kind + " is not supported", line, column + at);
    }
  }
}

// ---------------------------------------------------------------------------
// One-line JSX block components
// ---------------------------------------------------------------------------

function parseComponentLine(text: string, source: SourceLine, scope: MdxScope): MdxBlock {
  const indent = leadingSpaces(text);
  let at = indent;
  const where = (offset: number): number => source.column + offset;
  const fail = (reason: string, offset: number): never => {
    throw new MdxError(reason, source.line, where(offset));
  };

  if ((text[at] ?? "") !== "<") {
    return fail("expected a component", at);
  }
  at += 1;
  const nameStart = at;
  while (at < text.length && /[A-Za-z0-9_$]/u.test(text[at] ?? "")) {
    at += 1;
  }
  const name = text.slice(nameStart, at);
  if (name === "") {
    return fail("expected a component name after <", at);
  }
  if (!/^[A-Z]/u.test(name)) {
    return fail(
      "raw HTML is not supported: a block component name starts with an uppercase letter",
      nameStart,
    );
  }

  const props: Record<string, unknown> = {};
  let children: MdxInline[] | undefined;

  for (;;) {
    const spacedFrom = at;
    while (at < text.length && /[ \t]/u.test(text[at] ?? "")) {
      at += 1;
    }
    if (at >= text.length) {
      return fail("component is not closed on its own line with />", at);
    }
    if (text.startsWith("/>", at)) {
      at += 2;
      break;
    }
    if ((text[at] ?? "") === ">") {
      const closing = "</" + name + ">";
      const close = text.indexOf(closing, at + 1);
      if (close === -1) {
        return fail(
          "component children must be on the same line as the component, closed with </" +
            name +
            ">",
          at,
        );
      }
      const inner = text.slice(at + 1, close);
      if (inner.trim() === "") {
        return fail("component children are empty", at + 1);
      }
      const nested = inner.indexOf("<");
      if (nested !== -1) {
        return fail("raw HTML and nested components inside children are not supported", at + 1 + nested);
      }
      const inlineIndent = leadingSpaces(inner);
      children = parseInline(inner.trim(), source.line, where(at + 1 + inlineIndent));
      at = close + closing.length;
      break;
    }
    if ((text[at] ?? "") === "/") {
      return fail("expected />", at);
    }
    if (at === spacedFrom) {
      return fail("expected whitespace between props", at);
    }

    const propStart = at;
    while (at < text.length && /[A-Za-z0-9_:-]/u.test(text[at] ?? "")) {
      at += 1;
    }
    const propName = text.slice(propStart, at);
    if (propName === "" || !/^[A-Za-z_]/u.test(propName)) {
      return fail("expected a prop name or />, got " + describe(text[at] ?? ""), at);
    }
    if (Object.hasOwn(props, propName)) {
      return fail("duplicate prop " + JSON.stringify(propName), propStart);
    }

    let valueAt = at;
    while (valueAt < text.length && /[ \t]/u.test(text[valueAt] ?? "")) {
      valueAt += 1;
    }
    if ((text[valueAt] ?? "") !== "=") {
      props[propName] = true;
      continue;
    }
    at = valueAt + 1;
    while (at < text.length && /[ \t]/u.test(text[at] ?? "")) {
      at += 1;
    }
    if (at >= text.length) {
      return fail("prop " + JSON.stringify(propName) + " has no value", at);
    }

    const char = text[at] ?? "";
    if (char === '"') {
      const { value, next } = readQuoted(text, at, source, where);
      props[propName] = value;
      at = next;
    } else if (char === "{") {
      const expression = new ExpressionReader(text, at + 1, source, where, scope);
      props[propName] = expression.readBraced();
      at = expression.pos;
    } else {
      const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*/u.exec(text.slice(at));
      if (identifier === null) {
        return fail(
          "a prop value must be a quoted string, a brace expression or a scope identifier",
          at,
        );
      }
      const key = identifier[0];
      if (!Object.hasOwn(scope, key)) {
        return fail("unknown scope identifier " + JSON.stringify(key), at);
      }
      props[propName] = scope[key];
      at += key.length;
    }

    if (at < text.length && !/[ \t/>]/u.test(text[at] ?? "")) {
      return fail("expected whitespace, / or > after a prop value", at);
    }
  }

  const trailing = text.slice(at).trim();
  if (trailing !== "") {
    throw new MdxError(
      "a component must be on a line of its own",
      source.line,
      where(at + leadingSpaces(text.slice(at))),
    );
  }

  const resolved = scope[name];
  if (resolved === undefined) {
    throw new MdxError("unknown block component <" + name + ">", source.line, where(nameStart));
  }
  if (!isComponent(resolved)) {
    throw new MdxError(
      "scope value " + JSON.stringify(name) + " is " + describe(resolved) + ", not a component",
      source.line,
      where(nameStart),
    );
  }

  return children === undefined
    ? { type: "component", name, component: resolved, props }
    : { type: "component", name, component: resolved, props, children };
}

function readQuoted(
  text: string,
  start: number,
  source: SourceLine,
  where: (offset: number) => number,
): { value: string; next: number } {
  let value = "";
  let at = start + 1;
  while (at < text.length) {
    const char = text[at] ?? "";
    if (char === '"') {
      return { value, next: at + 1 };
    }
    if (char === "\\") {
      const escaped = text[at + 1] ?? "";
      const map: Record<string, string> = {
        n: "\n",
        t: "\t",
        '"': '"',
        "\\": "\\",
      };
      if (!Object.hasOwn(map, escaped)) {
        throw new MdxError(
          "unsupported escape backslash-" + escaped + " in a quoted prop value",
          source.line,
          where(at),
        );
      }
      value += map[escaped] ?? "";
      at += 2;
      continue;
    }
    value += char;
    at += 1;
  }
  throw new MdxError("quoted prop value is not closed", source.line, where(start));
}

/**
 * Reads the expression inside one {...} prop value. Only literals and scope
 * identifiers are supported: {3}, {"x"}, {[a, b]}, {{kind: "data"}}. Anything
 * that looks like code (calls, operators, template strings) is an error rather
 * than a guess.
 */
class ExpressionReader {
  private readonly text: string;
  private readonly source: SourceLine;
  private readonly where: (offset: number) => number;
  private readonly scope: MdxScope;
  pos: number;

  constructor(
    text: string,
    pos: number,
    source: SourceLine,
    where: (offset: number) => number,
    scope: MdxScope,
  ) {
    this.text = text;
    this.pos = pos;
    this.source = source;
    this.where = where;
    this.scope = scope;
  }

  readBraced(): unknown {
    const value = this.readValue();
    this.skipSpace();
    if ((this.text[this.pos] ?? "") !== "}") {
      this.fail("expected } to close the prop expression");
    }
    this.pos += 1;
    return value;
  }

  private fail(reason: string, at = this.pos): never {
    throw new MdxError(reason, this.source.line, this.where(at));
  }

  private skipSpace(): void {
    while (this.pos < this.text.length && /[ \t]/u.test(this.text[this.pos] ?? "")) {
      this.pos += 1;
    }
  }

  private readValue(): unknown {
    this.skipSpace();
    if (this.pos >= this.text.length) {
      return this.fail("prop expression is empty");
    }
    const char = this.text[this.pos] ?? "";
    if (char === '"' || char === "'") {
      return this.readString(char);
    }
    if (char === "[") {
      return this.readArray();
    }
    if (char === "{") {
      return this.readObject();
    }
    if (char === "-" || /[0-9]/u.test(char)) {
      return this.readNumber();
    }
    const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*/u.exec(this.text.slice(this.pos));
    if (identifier === null) {
      return this.fail(
        "unsupported expression " + describe(char) + "; use a literal or a scope identifier",
      );
    }
    const word = identifier[0];
    this.pos += word.length;
    if (word === "true") {
      return true;
    }
    if (word === "false") {
      return false;
    }
    if (word === "null") {
      return null;
    }
    if (!Object.hasOwn(this.scope, word)) {
      return this.fail("unknown scope identifier " + JSON.stringify(word), this.pos - word.length);
    }
    return this.scope[word];
  }

  private readString(quote: string): string {
    const start = this.pos;
    this.pos += 1;
    let value = "";
    while (this.pos < this.text.length) {
      const char = this.text[this.pos] ?? "";
      if (char === quote) {
        this.pos += 1;
        return value;
      }
      if (char === "\\") {
        const escaped = this.text[this.pos + 1] ?? "";
        const map: Record<string, string> = {
          n: "\n",
          t: "\t",
          '"': '"',
          "'": "'",
          "\\": "\\",
        };
        if (!Object.hasOwn(map, escaped)) {
          return this.fail("unsupported escape in a string", this.pos);
        }
        value += map[escaped] ?? "";
        this.pos += 2;
        continue;
      }
      value += char;
      this.pos += 1;
    }
    return this.fail("string is not closed", start);
  }

  private readNumber(): number {
    const match = /^-?\d+(?:\.\d+)?/u.exec(this.text.slice(this.pos));
    if (match === null) {
      return this.fail("malformed number");
    }
    this.pos += match[0].length;
    return Number(match[0]);
  }

  private readArray(): unknown[] {
    this.pos += 1;
    const values: unknown[] = [];
    for (;;) {
      this.skipSpace();
      if ((this.text[this.pos] ?? "") === "]") {
        this.pos += 1;
        return values;
      }
      if (this.pos >= this.text.length) {
        return this.fail("array is not closed");
      }
      values.push(this.readValue());
      this.skipSpace();
      const separator = this.text[this.pos] ?? "";
      if (separator === ",") {
        this.pos += 1;
        continue;
      }
      if (separator === "]") {
        this.pos += 1;
        return values;
      }
      return this.fail("expected , or ] in an array");
    }
  }

  private readObject(): Record<string, unknown> {
    this.pos += 1;
    const values: Record<string, unknown> = {};
    for (;;) {
      this.skipSpace();
      if ((this.text[this.pos] ?? "") === "}") {
        this.pos += 1;
        return values;
      }
      if (this.pos >= this.text.length) {
        return this.fail("object is not closed");
      }
      const char = this.text[this.pos] ?? "";
      let key: string;
      if (char === '"' || char === "'") {
        key = this.readString(char);
      } else {
        const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*/u.exec(this.text.slice(this.pos));
        if (identifier === null) {
          return this.fail("object keys must be strings or identifiers");
        }
        key = identifier[0];
        this.pos += key.length;
      }
      if (Object.hasOwn(values, key)) {
        return this.fail("duplicate object key " + JSON.stringify(key));
      }
      this.skipSpace();
      if ((this.text[this.pos] ?? "") !== ":") {
        return this.fail("expected : after an object key");
      }
      this.pos += 1;
      values[key] = this.readValue();
      this.skipSpace();
      const separator = this.text[this.pos] ?? "";
      if (separator === ",") {
        this.pos += 1;
        continue;
      }
      if (separator === "}") {
        this.pos += 1;
        return values;
      }
      return this.fail("expected , or } in an object");
    }
  }
}

// ---------------------------------------------------------------------------
// The docs scope: the block components the content may use
// ---------------------------------------------------------------------------

type ScopeProps = Record<string, unknown>;

function childrenOf(props: ScopeProps): ReactNode {
  return props.children as ReactNode;
}

function stringProp(props: ScopeProps, name: string): string | undefined {
  const value = props[name];
  return typeof value === "string" ? value : undefined;
}

function arrayProp<T>(props: ScopeProps, name: string): readonly T[] {
  const value = props[name];
  return Array.isArray(value) ? (value as T[]) : [];
}

/** A tinted aside for one point that does not belong in the flow of a section. */
function Callout(props: ScopeProps): ReactNode {
  const tone = stringProp(props, "tone") ?? "note";
  const title = stringProp(props, "title");
  // A div, not an aside: the docs shell styles its sidebar as every aside on
  // the page (sticky, viewport height), and a content callout is not that.
  return createElement(
    "div",
    { className: "callout callout-" + tone, role: "note" },
    title === undefined ? null : createElement("p", { className: "callout-title" }, title),
    createElement("div", { className: "callout-body" }, childrenOf(props)),
  );
}

/** A two-column list of a component's fixed decisions: width, radius, whatever is constant. */
function SpecList(props: ScopeProps): ReactNode {
  const items = arrayProp<readonly [string, string]>(props, "items");
  return createElement(
    "dl",
    { className: "spec-list" },
    items.map((item, at) => {
      const name = item[0] ?? "";
      const value = item[1] ?? "";
      return createElement(
        "div",
        { key: at },
        createElement("dt", null, createElement("code", null, name)),
        createElement("dd", null, value),
      );
    }),
  );
}

/** A prop-by-prop type table, the same shape a component's API table uses. */
function TypeTable(props: ScopeProps): ReactNode {
  const rows = arrayProp<Record<string, unknown>>(props, "rows");
  return createElement(
    "table",
    { className: "type-table" },
    createElement(
      "thead",
      null,
      createElement(
        "tr",
        null,
        createElement("th", null, "Prop"),
        createElement("th", null, "Type"),
        createElement("th", null, "Notes"),
      ),
    ),
    createElement(
      "tbody",
      null,
      rows.map((row, at) =>
        createElement(
          "tr",
          { key: at },
          createElement("td", null, createElement("code", null, String(row.name ?? ""))),
          createElement("td", null, createElement("code", null, String(row.type ?? ""))),
          createElement("td", null, String(row.note ?? "")),
        ),
      ),
    ),
  );
}

/** The data-* and aria-* attributes a component writes, and where it writes them. */
function DataAttributes(props: ScopeProps): ReactNode {
  const rows = arrayProp<Record<string, unknown>>(props, "rows");
  return createElement(
    "table",
    { className: "data-attributes" },
    createElement(
      "thead",
      null,
      createElement(
        "tr",
        null,
        createElement("th", null, "Attribute"),
        createElement("th", null, "Part"),
      ),
    ),
    createElement(
      "tbody",
      null,
      rows.map((row, at) =>
        createElement(
          "tr",
          { key: at },
          createElement("td", null, createElement("code", null, String(row.name ?? ""))),
          createElement("td", null, String(row.where ?? "")),
        ),
      ),
    ),
  );
}

/** A grid of component links, by package subpath name. */
function ComponentGrid(props: ScopeProps): ReactNode {
  const names = arrayProp<string>(props, "names");
  return createElement(
    "ul",
    { className: "component-grid" },
    names.map((name) => {
      const doc = components.find((candidate) => candidate.name === name);
      return createElement(
        "li",
        { key: name },
        createElement(
          "a",
          { href: "#" + name },
          createElement("span", { className: "card-title" }, doc?.title ?? name),
          createElement("code", { className: "card-path" }, name),
        ),
      );
    }),
  );
}

/** One real example, mounted from the docs app's own registry. */
function ExampleRef(props: ScopeProps): ReactNode {
  const id = stringProp(props, "id") ?? "";
  const example = examples.find((candidate) => candidate.id === id);
  if (example === undefined) {
    return createElement(
      "p",
      { className: "hint", role: "alert" },
      "No example with id " + JSON.stringify(id) + " is registered.",
    );
  }
  return createElement(
    "figure",
    { className: "example-ref", id: id },
    createElement(
      "figcaption",
      null,
      createElement("code", null, id),
      " \u2014 ",
      example.title,
    ),
    createElement("div", { className: "stage" }, createElement(example.render)),
  );
}

/** A keyboard table, the same two columns a component page's keyboard section uses. */
function KeyTable(props: ScopeProps): ReactNode {
  const rows = arrayProp<Record<string, unknown>>(props, "rows");
  return createElement(
    "table",
    { className: "key-table" },
    createElement(
      "thead",
      null,
      createElement("tr", null, createElement("th", null, "Keys"), createElement("th", null, "Does")),
    ),
    createElement(
      "tbody",
      null,
      rows.map((row, at) =>
        createElement(
          "tr",
          { key: at },
          createElement(
            "td",
            null,
            String(row.keys ?? "")
              .split(" ")
              .map((key, keyAt) => createElement("kbd", { key: keyAt }, key)),
          ),
          createElement("td", null, String(row.does ?? "")),
        ),
      ),
    ),
  );
}

/** A code block whose text is authored as children rather than a fence. */
function Code(props: ScopeProps): ReactNode {
  const lang = stringProp(props, "lang");
  return createElement(
    "div",
    { className: "code-block" },
    createElement(
      "pre",
      { tabIndex: 0 },
      createElement("code", lang === undefined ? null : { "data-lang": lang }, childrenOf(props)),
    ),
  );
}

/**
 * The scope a document is compiled against. Names are block components; the
 * lower-case entries are the values the Authoring page passes as bare
 * identifiers, so the prop grammar's third form is exercised by real content.
 */
export const docsScope: MdxScope = Object.freeze({
  Callout,
  SpecList,
  TypeTable,
  DataAttributes,
  ComponentGrid,
  ExampleRef,
  KeyTable,
  Code,
  calloutTone: "warn",
  specItems: [
    ["Width", "320px"],
    ["Radius", "var(--ui-radius-md)"],
    ["Motion", "140ms, ease-out"],
  ],
  typeRows: [
    { name: "label", type: "string", note: "Required; the button's name." },
    { name: "variant", type: "'solid' | 'quiet'", note: "Defaults to solid." },
    { name: "onPress", type: "(event) => void", note: "Runs on activation." },
  ],
  dataRows: [
    { name: "data-state", where: "host element" },
    { name: "aria-expanded", where: "trigger" },
    { name: "data-part", where: "panel, item" },
  ],
  gridNames: ["button", "tabs", "menu"],
  exampleId: "button-basic",
  keyRows: [
    { keys: "Space Enter", does: "Activates the focused button." },
    { keys: "Tab", does: "Moves to the next control." },
  ],
});

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

/** The blocks as React nodes. Keys come from position, which is stable per compiled document. */
export function renderMdx(blocks: readonly MdxBlock[]): ReactNode {
  return blocks.map((block, at) => renderBlock(block, at));
}

function renderBlock(block: MdxBlock, key: number): ReactNode {
  switch (block.type) {
    case "heading": {
      const tag = "h" + block.depth;
      return createElement(tag, { key, id: block.id }, block.text);
    }
    case "paragraph":
      return createElement("p", { key }, renderInline(block.inline));
    case "list": {
      const tag = block.ordered ? "ol" : "ul";
      return createElement(
        tag,
        { key },
        block.items.map((item, at) => createElement("li", { key: at }, renderInline(item))),
      );
    }
    case "blockquote":
      return createElement("blockquote", { key }, renderMdx(block.blocks));
    case "code":
      return createElement(
        "pre",
        { key },
        createElement("code", block.lang === "" ? null : { "data-lang": block.lang }, block.text),
      );
    case "hr":
      return createElement("hr", { key });
    case "table":
      return createElement(
        "div",
        { key, className: "mdx-table" },
        createElement(
          "table",
          null,
          createElement(
            "thead",
            null,
            createElement(
              "tr",
              null,
              block.head.map((cell, at) =>
                createElement(
                  "th",
                  { key: at, style: alignStyle(block.align[at] ?? null) },
                  renderInline(cell),
                ),
              ),
            ),
          ),
          createElement(
            "tbody",
            null,
            block.rows.map((row, rowAt) =>
              createElement(
                "tr",
                { key: rowAt },
                row.map((cell, at) =>
                  createElement(
                    "td",
                    { key: at, style: alignStyle(block.align[at] ?? null) },
                    renderInline(cell),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    case "component": {
      const props: Record<string, unknown> = { key, ...block.props };
      if (block.children === undefined) {
        return createElement(block.component, props);
      }
      return createElement(block.component, props, renderInline(block.children));
    }
  }
}

function alignStyle(align: MdxAlign | null): { textAlign: MdxAlign } | undefined {
  return align === null ? undefined : { textAlign: align };
}

function renderInline(inline: readonly MdxInline[]): ReactNode {
  return inline.map((run, at) => {
    switch (run.type) {
      case "text":
        return run.text;
      case "code":
        return createElement("code", { key: at }, run.text);
      case "strong":
        return createElement("strong", { key: at }, run.text);
      case "em":
        return createElement("em", { key: at }, run.text);
      case "link":
        return createElement("a", { key: at, href: run.href }, run.text);
    }
  });
}

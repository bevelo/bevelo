import { createContext, createElement, Fragment, useContext, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { components, examples } from "@ui-kit/examples";
import {
  INLINE_ELEMENTS,
  MdxError,
  describeValue,
  evaluateExpression,
  isRelativeAssetSource,
  scanModuleStatements,
} from "./mdx-runtime";
import type {
  ExpressionFeature,
  MdxExport,
  MdxImport,
  MdxScope,
  SourceLine,
  TextLocation,
} from "./mdx-runtime";
import { slug } from "./markdown";

export { MdxError } from "./mdx-runtime";
export type { MdxExport, MdxImport, MdxScope, SourceLine, TextLocation } from "./mdx-runtime";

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
 * The grammar, which the Authoring page documents construct by construct:
 *
 *   frontmatter, ATX and setext headings, paragraphs, bullet and ordered lists
 *   nested to any depth (with continuation lines), blockquotes, fenced and
 *   indented code, horizontal rules, GFM pipe tables, images, raw HTML from a
 *   documented whitelist, and footnotes rendered at the end of the document;
 *   inline code, bold, italic, strikethrough, backslash escapes, inline links,
 *   reference links, footnote references, inline JSX elements and brace
 *   expressions; MDX comments; JSX block components with quoted, brace,
 *   bare-identifier or boolean props, which may span lines, take markdown
 *   children as blocks, and nest.
 *
 * A brace expression is parsed and evaluated by lib/mdx-runtime.ts against a
 * scope, not by new Function: literals, arrays, objects (with spread), template
 * strings, regex literals, member access and optional chaining, calls (with
 * spread), arrow functions, new/typeof/void/in/instanceof, JSX (including
 * fragments), and nothing that reaches a global object. A document may also
 * import values from relative modules and workspace packages, export its own
 * values including a default, which is what makes an .mdx file a module rather
 * than text.
 *
 * Everything else is an error with the line and column it was found at. The
 * compiler never drops a construct silently: raw HTML outside the whitelist, an
 * unknown footnote, an unresolvable relative image or an unclosed inline marker
 * throws MdxError instead of being rendered as its literal text.
 *
 * Kept free of JSX on purpose: check-mdx.mjs loads this file through
 * vite-plus/register in plain Node, and the build validates content with the
 * same compiler the site renders with.
 */

const BACKTICK = "\u0060";

/** A run inside a line: text, or one of the inline spans the content uses. */
export type MdxInline =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "code"; readonly text: string }
  | { readonly type: "strong"; readonly text: string }
  | { readonly type: "em"; readonly text: string }
  | { readonly type: "strike"; readonly text: string }
  | { readonly type: "link"; readonly text: string; readonly href: string }
  | {
      /** An image: resolved src (from the loader when it was relative) and alt text. */
      readonly type: "image";
      readonly alt: string;
      readonly src: string;
    }
  | {
      /** A [^label] reference, numbered by its definition's position. */
      readonly type: "footnoteRef";
      readonly label: string;
      readonly number: number;
    }
  | { readonly type: "expression"; readonly value: unknown }
  | {
      readonly type: "element";
      readonly name: string;
      /** The scope component the name resolved to, or the intrinsic tag name. */
      readonly component: string | MdxComponent;
      readonly props: Readonly<Record<string, unknown>>;
      readonly children: readonly MdxInline[];
    };

/** Column alignment a GFM table asks for, from the delimiter row's colons. */
export type MdxAlign = "left" | "center" | "right";

/** One item of a list: its own text, plus the blocks nested under it. */
export interface MdxListItem {
  readonly inline: readonly MdxInline[];
  /** A nested list, a second paragraph, a code block - whatever is indented under the item. */
  readonly blocks?: readonly MdxBlock[];
}

/** One rendered footnote: its label, its number and its definition's inline text. */
export interface MdxFootnote {
  readonly label: string;
  readonly number: number;
  readonly inline: readonly MdxInline[];
}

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
      readonly items: readonly MdxListItem[];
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
      /** The scope component the name resolved to, or "div" for allowed raw HTML. */
      readonly component: string | MdxComponent;
      readonly props: Readonly<Record<string, unknown>>;
      /** One-line children, parsed as inline markdown, when the tag had them. */
      readonly children?: readonly MdxInline[];
      /** Block children: markdown blocks and nested components, when it had those. */
      readonly blocks?: readonly MdxBlock[];
    }
  | { readonly type: "footnotes"; readonly items: readonly MdxFootnote[] }
  | { readonly type: "expression"; readonly value: unknown };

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

/** What a compile needs beyond the scope: the modules an import names. */
export interface MdxCompileOptions {
  /**
   * The namespace of every module an import statement names (relative or a
   * workspace package), keyed by the specifier exactly as written. A compile
   * without a loader (the Vite ?raw path) cannot resolve an import and says so.
   */
  readonly modules?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  /**
   * The resolved URL of every relative image the document names, keyed by the
   * src exactly as written. Absolute and remote srcs are attributes, not assets,
   * so they need no entry. A compile without a loader cannot resolve a relative
   * image and says so.
   */
  readonly assets?: Readonly<Record<string, string>>;
}

/** What one compiled document used, for a validator's report. */
export interface MdxDocumentInfo {
  readonly imports: readonly MdxImport[];
  readonly exports: readonly MdxExport[];
  /** How many of each construct the document used, by name. */
  readonly constructs: Readonly<Record<string, number>>;
}

/** What each compiled document used, kept out of its shape on purpose. */
const documentInfo = new WeakMap<CompiledMdx, MdxDocumentInfo>();

/** The imports, exports and construct counts one compiled document had. */
export function documentOf(compiled: CompiledMdx): MdxDocumentInfo {
  return documentInfo.get(compiled) ?? { imports: [], exports: [], constructs: {} };
}

/** The places a parse increments a construct count. */
interface ConstructCounts extends Record<string, number> {
  imports: number;
  packageImports: number;
  exports: number;
  expressions: number;
  templateStrings: number;
  inlineElements: number;
  blockChildren: number;
  inlineChildren: number;
  multilineTags: number;
  comments: number;
  referenceLinks: number;
  referenceDefinitions: number;
  images: number;
  strikethroughs: number;
  escapes: number;
  indentedCodeBlocks: number;
  setextHeadings: number;
  nestedLists: number;
  listContinuations: number;
  rawHtml: number;
  footnotes: number;
  footnoteDefinitions: number;
  new: number;
  typeof: number;
  void: number;
  optionalChaining: number;
  spread: number;
  regex: number;
  fragment: number;
  in: number;
  instanceof: number;
}

/** Start the count at zero for every construct a validator reports. */
function emptyCounts(): ConstructCounts {
  return {
    imports: 0,
    packageImports: 0,
    exports: 0,
    expressions: 0,
    templateStrings: 0,
    inlineElements: 0,
    blockChildren: 0,
    inlineChildren: 0,
    multilineTags: 0,
    comments: 0,
    referenceLinks: 0,
    referenceDefinitions: 0,
    images: 0,
    strikethroughs: 0,
    escapes: 0,
    indentedCodeBlocks: 0,
    setextHeadings: 0,
    nestedLists: 0,
    listContinuations: 0,
    rawHtml: 0,
    footnotes: 0,
    footnoteDefinitions: 0,
    new: 0,
    typeof: 0,
    void: 0,
    optionalChaining: 0,
    spread: 0,
    regex: 0,
    fragment: 0,
    in: 0,
    instanceof: 0,
  };
}

/** One source line, with where its content starts in the file. */
type Line = SourceLine;

/** What every parse function needs: the scope, the targets, the counts. */
interface ParseContext {
  readonly env: Readonly<Record<string, unknown>>;
  readonly references: ReadonlyMap<string, string>;
  /** Footnote definitions, keyed by label, numbered in definition order. */
  readonly footnotes: ReadonlyMap<string, { readonly number: number }>;
  /** Resolved relative image URLs, keyed by the src as written. */
  readonly assets: Readonly<Record<string, string>> | undefined;
  readonly counts: ConstructCounts;
  /** Count one expression feature as the expression parser meets it. */
  readonly report: (feature: ExpressionFeature) => void;
}

const headingPattern = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const bulletPattern = /^( {0,3})([-*+])[ \t]+(.*)$/;
const orderedPattern = /^( {0,3})(\d{1,9})[.)][ \t]+(.*)$/;
const fenceOpenPattern = /^ {0,3}(\u0060{3,})[ \t]*(.*)$/;
const fenceClosePattern = /^ {0,3}\u0060{3,}[ \t]*$/;
const hrPattern = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const blockquotePattern = /^ {0,3}>[ \t]?(.*)$/;
const frontmatterLinePattern = /^([A-Za-z][A-Za-z0-9_-]*)[ \t]*:[ \t]*(.*)$/;
const referenceDefinitionPattern = /^ {0,3}\[([^\]]+)\]:[ \t]*(\S+)[ \t]*$/;
/** A setext underline: = for level one, - for level two. */
const setextEqualsPattern = /^ {0,3}=+[ \t]*$/;
const setextDashPattern = /^ {0,3}-+[ \t]*$/;
const footnoteDefinitionPattern = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/;
const footnoteReferencePattern = /^\[\^([^\]\s]+)\]/u;
const imagePattern = /^!\[([^\]]*)\]\(([^)\s]+)\)/u;

/**
 * The characters a backslash may escape, which is ASCII punctuation: the
 * markdown marker set plus the inline HTML delimiters.
 */
const ESCAPABLE = new Set(
  "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~".split(""),
);

/**
 * The raw HTML this content may write: the inline elements above, plus a class
 * attribute on <span> and on a block-level <div>. Everything else is rejected
 * with its file, line and column rather than passed through.
 */
const RAW_CLASS_ELEMENTS: ReadonlySet<string> = new Set(["span"]);
const RAW_BLOCK_ELEMENT = "div";

/** The one attribute a raw element may carry, mapped to React's prop name. */
const RAW_CLASS_ATTRIBUTE = "class";

const isBlank = (text: string): boolean => text.trim() === "";

function leadingSpaces(text: string): number {
  return text.length - text.trimStart().length;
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
 * The body lines as one string, with a map back to file coordinates. A JSX
 * element or a brace expression can run over several lines, so its scanner
 * works on offsets into this text and asks for the line and column of one.
 */
class FlatText {
  readonly text: string;
  private readonly lines: readonly Line[];
  private readonly starts: number[];

  constructor(lines: readonly Line[]) {
    const starts: number[] = [];
    let offset = 0;
    for (const line of lines) {
      if (starts.length > 0) {
        offset += 1;
      }
      starts.push(offset);
      offset += line.text.length;
    }
    this.lines = lines;
    this.starts = starts;
    this.text = lines.map((line) => line.text).join("\n");
  }

  offsetOf(lineIndex: number, columnOffset: number): number {
    return (this.starts[lineIndex] ?? 0) + columnOffset;
  }

  lineIndexAt(offset: number): number {
    let low = 0;
    let high = Math.max(0, this.starts.length - 1);
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if ((this.starts[mid] ?? 0) <= offset) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    return low;
  }

  locationAt(offset: number): TextLocation {
    const index = this.lineIndexAt(offset);
    const line = this.lines[index];
    const start = this.starts[index] ?? 0;
    return {
      line: line?.line ?? 1,
      column: (line?.column ?? 1) + (offset - start),
    };
  }

  /** The lines covering the character range [from, to). */
  linesBetween(from: number, to: number): Line[] {
    const out: Line[] = [];
    let at = from;
    while (at <= to) {
      const location = this.locationAt(at);
      const newline = this.text.indexOf("\n", at);
      const end = newline === -1 ? this.text.length : newline;
      out.push({ text: this.text.slice(at, Math.min(end, to)), line: location.line, column: location.column });
      if (end >= to) {
        break;
      }
      at = end + 1;
    }
    return out;
  }
}

/** Dispose of the indentation a JSX element's children were written with. */
function dedent(lines: readonly Line[]): Line[] {
  let min = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    if (isBlank(line.text)) {
      continue;
    }
    min = Math.min(min, leadingSpaces(line.text));
  }
  if (!Number.isFinite(min) || min === 0) {
    return [...lines];
  }
  return lines.map((line) =>
    isBlank(line.text)
      ? { text: "", line: line.line, column: line.column }
      : { text: line.text.slice(min), line: line.line, column: line.column + min },
  );
}

// ---------------------------------------------------------------------------
// Scanning helpers shared by the block and inline JSX readers
// ---------------------------------------------------------------------------

/** The offset after a quoted string that starts at offset. */
function skipQuoted(text: string, offset: number, flat: FlatText): number {
  const quote = text[offset] ?? "";
  let at = offset + 1;
  while (at < text.length) {
    const char = text[at] ?? "";
    if (char === "\\") {
      at += 2;
      continue;
    }
    if (char === quote) {
      return at + 1;
    }
    at += 1;
  }
  const where = flat.locationAt(offset);
  throw new MdxError("the quoted value is not closed", where.line, where.column);
}

/** The offset after a template literal that starts at offset. */
function skipTemplate(text: string, offset: number, flat: FlatText): number {
  let at = offset + 1;
  while (at < text.length) {
    const char = text[at] ?? "";
    if (char === "\\") {
      at += 2;
      continue;
    }
    if (char === BACKTICK) {
      return at + 1;
    }
    if (char === "$" && (text[at + 1] ?? "") === "{") {
      at = skipBraces(text, at + 1, flat);
      continue;
    }
    at += 1;
  }
  const where = flat.locationAt(offset);
  throw new MdxError("the template string is not closed", where.line, where.column);
}

/** The offset after the "}" that closes the "{" at open. */
function skipBraces(text: string, open: number, flat: FlatText): number {
  let depth = 0;
  let at = open;
  while (at < text.length) {
    const char = text[at] ?? "";
    if (char === '"' || char === "'") {
      at = skipQuoted(text, at, flat);
      continue;
    }
    if (char === BACKTICK) {
      at = skipTemplate(text, at, flat);
      continue;
    }
    if (char === "{") {
      depth += 1;
      at += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      at += 1;
      if (depth === 0) {
        return at;
      }
      continue;
    }
    at += 1;
  }
  const where = flat.locationAt(open);
  throw new MdxError("the brace expression is not closed with }", where.line, where.column);
}

/** The offset after a run of backticks and its closing run, or after the run. */
function skipBacktickRun(text: string, offset: number, flat: FlatText): number {
  let run = 0;
  while ((text[offset + run] ?? "") === BACKTICK) {
    run += 1;
  }
  const marker = BACKTICK.repeat(run);
  const close = text.indexOf(marker, offset + run);
  if (close === -1) {
    const where = flat.locationAt(offset);
    throw new MdxError("the code span is not closed", where.line, where.column);
  }
  return close + run;
}

/** Where one JSX tag starts and ends, without evaluating its props. */
interface TagShape {
  readonly name: string;
  readonly nameAt: number;
  readonly selfClosing: boolean;
  readonly end: number;
}

/** The structure of the opening tag at offset, for balancing a scan. */
function readTagShape(flat: FlatText, offset: number): TagShape {
  const text = flat.text;
  let at = offset;
  if ((text[at] ?? "") !== "<") {
    const where = flat.locationAt(at);
    throw new MdxError("expected a JSX element", where.line, where.column);
  }
  at += 1;
  const match = /^[A-Za-z][A-Za-z0-9_.:-]*/u.exec(text.slice(at));
  if (match === null) {
    const where = flat.locationAt(at);
    throw new MdxError("expected a tag name after <", where.line, where.column);
  }
  const name = match[0];
  const nameAt = at;
  at += name.length;
  for (;;) {
    while (at < text.length && /[ \t\n\r]/u.test(text[at] ?? "")) {
      at += 1;
    }
    if (at >= text.length) {
      const where = flat.locationAt(offset);
      throw new MdxError("<" + name + "> is not closed", where.line, where.column);
    }
    if (text.startsWith("/>", at)) {
      return { name, nameAt, selfClosing: true, end: at + 2 };
    }
    if ((text[at] ?? "") === ">") {
      return { name, nameAt, selfClosing: false, end: at + 1 };
    }
    const propMatch = /^[A-Za-z_][A-Za-z0-9_.:-]*/u.exec(text.slice(at));
    if (propMatch === null) {
      const where = flat.locationAt(at);
      throw new MdxError("expected a prop name or > in <" + name + ">", where.line, where.column);
    }
    at += propMatch[0].length;
    while (at < text.length && /[ \t\n\r]/u.test(text[at] ?? "")) {
      at += 1;
    }
    if ((text[at] ?? "") !== "=") {
      continue;
    }
    at += 1;
    while (at < text.length && /[ \t\n\r]/u.test(text[at] ?? "")) {
      at += 1;
    }
    const value = text[at] ?? "";
    if (value === '"' || value === "'") {
      at = skipQuoted(text, at, flat);
      continue;
    }
    if (value === "{") {
      at = skipBraces(text, at, flat);
      continue;
    }
    const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*/u.exec(text.slice(at));
    if (identifier === null) {
      const where = flat.locationAt(at);
      throw new MdxError("a prop value is a quoted string, a brace expression or a scope identifier", where.line, where.column);
    }
    at += identifier[0].length;
  }
}

/** The closing tag at offset: its name and the offset after ">". */
function readCloseTag(flat: FlatText, offset: number): { name: string; end: number } {
  const text = flat.text;
  let at = offset + 2;
  while (at < text.length && /[ \t\n\r]/u.test(text[at] ?? "")) {
    at += 1;
  }
  const match = /^[A-Za-z][A-Za-z0-9_.:-]*/u.exec(text.slice(at));
  if (match === null) {
    const where = flat.locationAt(at);
    throw new MdxError("expected a tag name after </", where.line, where.column);
  }
  const name = match[0];
  at += name.length;
  while (at < text.length && /[ \t\n\r]/u.test(text[at] ?? "")) {
    at += 1;
  }
  if ((text[at] ?? "") !== ">") {
    const where = flat.locationAt(at);
    throw new MdxError("expected > after </" + name, where.line, where.column);
  }
  return { name, end: at + 1 };
}

/** One opening tag with its props evaluated. */
interface TagRead {
  readonly name: string;
  readonly nameAt: number;
  readonly props: Record<string, unknown>;
  readonly selfClosing: boolean;
  readonly end: number;
}

/** Read the tag at offset and evaluate its props against the scope. */
function readTag(flat: FlatText, offset: number, ctx: ParseContext): TagRead {
  const text = flat.text;
  const shape = readTagShape(flat, offset);
  const startLine = flat.locationAt(offset).line;
  let at = shape.nameAt + shape.name.length;
  const props: Record<string, unknown> = {};

  const skipSpace = (): void => {
    while (at < text.length && /[ \t\n\r]/u.test(text[at] ?? "")) {
      at += 1;
    }
  };

  for (;;) {
    skipSpace();
    if (at >= text.length) {
      const where = flat.locationAt(offset);
      throw new MdxError("<" + shape.name + "> is not closed", where.line, where.column);
    }
    if (text.startsWith("/>", at)) {
      if (flat.locationAt(at).line > startLine) {
        ctx.counts.multilineTags += 1;
      }
      return { name: shape.name, nameAt: shape.nameAt, props, selfClosing: true, end: at + 2 };
    }
    if ((text[at] ?? "") === ">") {
      if (flat.locationAt(at).line > startLine) {
        ctx.counts.multilineTags += 1;
      }
      return { name: shape.name, nameAt: shape.nameAt, props, selfClosing: false, end: at + 1 };
    }
    const propAt = at;
    const propMatch = /^[A-Za-z_][A-Za-z0-9_.:-]*/u.exec(text.slice(at));
    if (propMatch === null) {
      const where = flat.locationAt(at);
      throw new MdxError("expected a prop name or > in <" + shape.name + ">", where.line, where.column);
    }
    const propName = propMatch[0];
    at += propName.length;
    if (Object.hasOwn(props, propName)) {
      const where = flat.locationAt(propAt);
      throw new MdxError("duplicate prop " + JSON.stringify(propName), where.line, where.column);
    }
    skipSpace();
    if ((text[at] ?? "") !== "=") {
      props[propName] = true;
      continue;
    }
    at += 1;
    skipSpace();
    if (at >= text.length) {
      const where = flat.locationAt(propAt);
      throw new MdxError("prop " + JSON.stringify(propName) + " has no value", where.line, where.column);
    }
    const char = text[at] ?? "";
    if (char === '"' || char === "'") {
      const quote = char;
      const valueAt = at;
      at += 1;
      let value = "";
      let closed = false;
      while (at < text.length) {
        const current = text[at] ?? "";
        if (current === "\\") {
          const escaped = text[at + 1] ?? "";
          const map: Record<string, string> = {
            n: "\n",
            t: "\t",
            r: "\r",
            '"': '"',
            "'": "'",
            "\\": "\\",
            "/": "/",
          };
          if (!Object.hasOwn(map, escaped)) {
            const where = flat.locationAt(at);
            throw new MdxError("unsupported escape backslash-" + escaped + " in a quoted prop value", where.line, where.column);
          }
          value += map[escaped] ?? "";
          at += 2;
          continue;
        }
        if (current === quote) {
          at += 1;
          closed = true;
          break;
        }
        value += current;
        at += 1;
      }
      if (!closed) {
        const where = flat.locationAt(valueAt);
        throw new MdxError("quoted prop value is not closed", where.line, where.column);
      }
      props[propName] = value;
    } else if (char === "{") {
      const end = skipBraces(text, at, flat);
      const inner = text.slice(at + 1, end - 1);
      const where = flat.locationAt(at + 1);
      if (inner.trim() === "") {
        throw new MdxError("prop " + JSON.stringify(propName) + " has an empty expression", where.line, where.column);
      }
      ctx.counts.expressions += 1;
      if (/\u0060/u.test(inner)) {
        ctx.counts.templateStrings += 1;
      }
      props[propName] = evaluateExpression(inner, where, ctx.env, ctx.report);
      at = end;
    } else {
      const identifier = /^[A-Za-z_$][A-Za-z0-9_$]*/u.exec(text.slice(at));
      if (identifier === null) {
        const where = flat.locationAt(at);
        throw new MdxError(
          "a prop value must be a quoted string, a brace expression or a scope identifier",
          where.line,
          where.column,
        );
      }
      const key = identifier[0];
      if (!(key in ctx.env)) {
        const where = flat.locationAt(at);
        throw new MdxError("unknown scope identifier " + JSON.stringify(key), where.line, where.column);
      }
      props[propName] = ctx.env[key];
      at += key.length;
    }

    if (at < text.length && !/[ \t\n\r/>]/u.test(text[at] ?? "")) {
      const where = flat.locationAt(at);
      throw new MdxError(
        "expected whitespace, / or > after a prop value",
        where.line,
        where.column,
      );
    }
  }
}

/**
 * The children of the element opened by the tag that ends at childrenStart:
 * where they end, and where the element ends. Nested tags are matched by name;
 * code spans, brace expressions and nested elements are skipped whole so a
 * "<" inside any of them is not read as a tag.
 */
function scanChildren(
  flat: FlatText,
  childrenStart: number,
  name: string,
): { childrenEnd: number; afterClose: number } {
  const text = flat.text;
  const stack: string[] = [];
  let at = childrenStart;
  while (at < text.length) {
    const char = text[at] ?? "";
    if (char === BACKTICK) {
      at = skipBacktickRun(text, at, flat);
      continue;
    }
    if (char === "{") {
      at = skipBraces(text, at, flat);
      continue;
    }
    if (char !== "<") {
      at += 1;
      continue;
    }
    if (text.startsWith("</", at)) {
      const close = readCloseTag(flat, at);
      if (stack.length === 0) {
        if (close.name !== name) {
          const where = flat.locationAt(at);
          throw new MdxError(
            "</" + close.name + "> closes <" + name + ">",
            where.line,
            where.column,
          );
        }
        return { childrenEnd: at, afterClose: close.end };
      }
      const open = stack.pop();
      if (open !== close.name) {
        const where = flat.locationAt(at);
        throw new MdxError(
          "</" + close.name + "> closes <" + String(open) + ">",
          where.line,
          where.column,
        );
      }
      at = close.end;
      continue;
    }
    const shape = readTagShape(flat, at);
    if (!shape.selfClosing) {
      stack.push(shape.name);
    }
    at = shape.end;
  }
  const where = flat.locationAt(childrenStart);
  throw new MdxError("<" + name + "> is not closed with </" + name + ">", where.line, where.column);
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
// One document
// ---------------------------------------------------------------------------

/**
 * Compile one document. The scope is the map every block component tag, every
 * inline element name and every identifier in a brace expression is resolved
 * against; an unknown name is an error rather than an empty element. The
 * options carry the modules a relative import names - a compile without them
 * cannot resolve an import and says so.
 */
export function compileMdx(
  source: string,
  scope: MdxScope,
  options: MdxCompileOptions = {},
): CompiledMdx {
  const normalized = source.replace(/\r\n?/gu, "\n");
  const lines = normalized.split("\n");
  const { frontmatter, firstBlockLine } = parseFrontmatter(lines);
  const body: Line[] = lines
    .slice(firstBlockLine)
    .map((text, at) => ({ text, line: firstBlockLine + at + 1, column: 1 }));

  const { statements, bodyStart } = scanModuleStatements(body);
  const counts = emptyCounts();
  const bindings: Record<string, unknown> = {};
  const imports: MdxImport[] = [];
  const exports: MdxExport[] = [];

  const report = (feature: ExpressionFeature): void => {
    counts[feature] = (counts[feature] ?? 0) + 1;
  };

  const declare = (name: string, value: unknown, line: number, column: number): void => {
    if (Object.hasOwn(bindings, name)) {
      throw new MdxError("duplicate module binding " + JSON.stringify(name), line, column);
    }
    if (Object.hasOwn(scope, name)) {
      throw new MdxError(
        "module binding " + JSON.stringify(name) + " is already provided by the docs scope",
        line,
        column,
      );
    }
    bindings[name] = value;
  };

  for (const statement of statements) {
    if (statement.kind === "import") {
      const imported = statement.statement;
      counts.imports += 1;
      if (!imported.specifier.startsWith(".")) {
        counts.packageImports += 1;
      }
      imports.push(imported);
      const namespace = options.modules?.[imported.specifier];
      if (namespace === undefined) {
        throw new MdxError(
          "cannot resolve import " +
            JSON.stringify(imported.specifier) +
            ": this compile was given no module loader for it",
          imported.line,
          imported.column,
        );
      }
      if (imported.namespace !== undefined) {
        declare(imported.namespace, namespace, imported.line, imported.column);
      }
      if (imported.defaultName !== undefined) {
        if (!("default" in namespace)) {
          throw new MdxError(
            JSON.stringify(imported.specifier) + " has no default export",
            imported.line,
            imported.column,
          );
        }
        declare(imported.defaultName, namespace.default, imported.line, imported.column);
      }
      for (const binding of imported.named) {
        if (!Object.hasOwn(namespace, binding.imported)) {
          throw new MdxError(
            JSON.stringify(imported.specifier) +
              " has no export named " +
              JSON.stringify(binding.imported),
            imported.line,
            imported.column,
          );
        }
        declare(binding.local, namespace[binding.imported], imported.line, imported.column);
      }
      continue;
    }
    const exported = statement.statement;
    counts.exports += 1;
    if (exported.expression.includes("\u0060")) {
      counts.templateStrings += 1;
    }
    const env: Record<string, unknown> = { ...scope, ...bindings };
    const value = evaluateExpression(
      exported.expression,
      { line: exported.line, column: exported.column },
      env,
      report,
    );
    exports.push(exported);
    declare(exported.name, value, exported.line, exported.column);
  }

  const env: Record<string, unknown> = { ...scope, ...bindings };
  const withFootnotes = collectFootnotes(body.slice(bodyStart), counts);
  const withReferences = collectReferences(withFootnotes.lines, counts);
  const ctx: ParseContext = {
    env,
    references: withReferences.references,
    footnotes: withFootnotes.footnotes,
    assets: options.assets,
    counts,
    report,
  };
  const blocks = parseBlocks(withReferences.lines, ctx);
  // Footnotes are a document-level list: they render after the last block, in
  // definition order, whether or not the prose referenced them.
  if (withFootnotes.definitions.length > 0) {
    blocks.push({
      type: "footnotes",
      items: withFootnotes.definitions.map((definition) => ({
        label: definition.label,
        number: definition.number,
        inline: parseInline(
          definition.text,
          { line: definition.line, column: definition.column },
          ctx,
        ),
      })),
    });
  }
  const compiled: CompiledMdx = { frontmatter, blocks, headings: headingsOf(blocks) };
  documentInfo.set(compiled, { imports, exports, constructs: { ...counts } });
  return compiled;
}

/**
 * Pull the footnote definitions out of the body, leaving blank lines where they
 * were. They become the footnotes block at the end of the document; their
 * numbers are their definition order, so a reference reads the same number.
 * Fenced code is copied untouched: a definition inside code is code.
 */
function collectFootnotes(
  lines: readonly Line[],
  counts: ConstructCounts,
): {
  definitions: { label: string; number: number; text: string; line: number; column: number }[];
  footnotes: Map<string, { number: number }>;
  lines: Line[];
} {
  const definitions: { label: string; number: number; text: string; line: number; column: number }[] = [];
  const footnotes = new Map<string, { number: number }>();
  const out: Line[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    if (fenceOpenPattern.test(line.text)) {
      out.push(line);
      index += 1;
      while (index < lines.length) {
        const inner = lines[index];
        if (inner === undefined) {
          break;
        }
        out.push(inner);
        index += 1;
        if (fenceClosePattern.test(inner.text)) {
          break;
        }
      }
      continue;
    }
    const match = footnoteDefinitionPattern.exec(line.text);
    if (match === null) {
      out.push(line);
      index += 1;
      continue;
    }
    const label = (match[1] ?? "").trim();
    if (footnotes.has(label)) {
      throw new MdxError(
        "duplicate footnote definition [^" + label + "]",
        line.line,
        leadingSpaces(line.text) + 1,
      );
    }
    const text = (match[2] ?? "").trim();
    if (text === "") {
      throw new MdxError(
        "footnote [^" + label + "] has no text",
        line.line,
        leadingSpaces(line.text) + 1,
      );
    }
    const number = definitions.length + 1;
    footnotes.set(label, { number });
    definitions.push({
      label,
      number,
      text,
      line: line.line,
      column: line.column + line.text.indexOf(text),
    });
    counts.footnoteDefinitions += 1;
    out.push({ text: "", line: line.line, column: line.column });
    index += 1;
  }
  return { definitions, footnotes, lines: out };
}

/**
 * Pull the reference-link definitions out of the body, leaving blank lines
 * where they were, so a definition is not also read as prose. Fenced code is
 * copied untouched: a definition inside code is code.
 */
function collectReferences(
  lines: readonly Line[],
  counts: ConstructCounts,
): {
  references: Map<string, string>;
  lines: Line[];
} {
  const references = new Map<string, string>();
  const out: Line[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    if (fenceOpenPattern.test(line.text)) {
      out.push(line);
      index += 1;
      while (index < lines.length) {
        const inner = lines[index];
        if (inner === undefined) {
          break;
        }
        out.push(inner);
        index += 1;
        if (fenceClosePattern.test(inner.text)) {
          break;
        }
      }
      continue;
    }
    const match = referenceDefinitionPattern.exec(line.text);
    if (match === null) {
      out.push(line);
      index += 1;
      continue;
    }
    const label = (match[1] ?? "").trim().toLowerCase();
    if (references.has(label)) {
      throw new MdxError(
        "duplicate reference definition [" + label + "]",
        line.line,
        leadingSpaces(line.text) + 1,
      );
    }
    references.set(label, match[2] ?? "");
    counts.referenceDefinitions += 1;
    out.push({ text: "", line: line.line, column: line.column });
    index += 1;
  }
  return { references, lines: out };
}

/** The document's headings, in order, for a table of contents. */
export function headingsOf(blocks: readonly MdxBlock[]): MdxHeading[] {
  return blocks.flatMap((block) =>
    block.type === "heading" ? [{ id: block.id, depth: block.depth, text: block.text }] : [],
  );
}

function inlineText(inline: readonly MdxInline[]): string {
  return inline
    .map((run) => {
      switch (run.type) {
        case "text":
        case "code":
        case "strong":
        case "em":
        case "strike":
        case "link":
          return run.text;
        case "image":
          return run.alt;
        case "footnoteRef":
          return "";
        case "element":
          return inlineText(run.children);
        case "expression":
          return typeof run.value === "string" || typeof run.value === "number"
            ? String(run.value)
            : "";
      }
    })
    .join("");
}

/** The document's prose as plain lines, for a search index. Code is left out. */
export function textOf(blocks: readonly MdxBlock[]): string[] {
  return blocks.flatMap((block) => {
    switch (block.type) {
      case "paragraph":
        return [inlineText(block.inline)];
      case "list":
        return block.items.flatMap((item) => [
          inlineText(item.inline),
          ...(item.blocks === undefined ? [] : textOf(item.blocks)),
        ]);
      case "blockquote":
        return textOf(block.blocks);
      case "table":
        return [
          block.head.map(inlineText).join(" "),
          ...block.rows.map((row) => row.map(inlineText).join(" ")),
        ];
      case "footnotes":
        return block.items.map((item) => inlineText(item.inline));
      case "heading":
      case "code":
      case "hr":
      case "component":
      case "expression":
        return [];
    }
  });
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

function isModuleStatementLine(head: string): boolean {
  if (/^import\s/u.test(head)) {
    return /^import\s.*from\s+["']/u.test(head) || /^import\s+["']/u.test(head);
  }
  if (/^export\s/u.test(head)) {
    return /^export\s+(?:const|default|function|class|\{|\*)/u.test(head);
  }
  return false;
}

/** The element name when a line starts with an inline element, else undefined. */
function inlineElementStart(head: string): string | undefined {
  const match = /^<([A-Za-z][A-Za-z0-9_.:-]*)/u.exec(head);
  if (match === null) {
    return undefined;
  }
  const name = match[1] ?? "";
  return !/^[A-Z]/u.test(name) && INLINE_ELEMENTS.has(name) ? name : undefined;
}

/** Whether the line at index starts a block, so a paragraph has to stop. */
function startsBlock(lines: readonly Line[], index: number): boolean {
  const line = lines[index];
  if (line === undefined) {
    return false;
  }
  const head = line.text.trimStart();
  return (
    fenceOpenPattern.test(line.text) ||
    headingPattern.test(line.text) ||
    hrPattern.test(line.text) ||
    blockquotePattern.test(line.text) ||
    bulletPattern.test(line.text) ||
    orderedPattern.test(line.text) ||
    isTableStart(lines, index) ||
    (head.startsWith("<") && inlineElementStart(head) === undefined) ||
    head.startsWith("{")
  );
}

function parseBlocks(lines: readonly Line[], ctx: ParseContext): MdxBlock[] {
  const blocks: MdxBlock[] = [];
  const flat = new FlatText(lines);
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
      index = parseIndentedCode(lines, index, blocks, ctx);
      continue;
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
      index = parseBlockquote(lines, index, ctx, blocks);
      continue;
    }

    if (isTableStart(lines, index)) {
      index = parseTable(lines, index, ctx, blocks);
      continue;
    }

    if (bulletPattern.test(text) || orderedPattern.test(text)) {
      index = parseList(lines, index, ctx, blocks);
      continue;
    }

    const head = text.trimStart();
    if (head.startsWith("<")) {
      // A line may open with an inline element and still be prose; only a tag
      // that is not one of the inline elements is a block component.
      if (inlineElementStart(head) !== undefined) {
        index = parseParagraph(lines, index, ctx, blocks);
      } else {
        index = parseJsxBlock(lines, flat, index, ctx, blocks);
      }
      continue;
    }
    if (head.startsWith("{")) {
      index = parseBraceBlock(lines, flat, index, ctx, blocks);
      continue;
    }
    if (isModuleStatementLine(head)) {
      throw new MdxError(
        "module statements (import, export) must come before the document body",
        current.line,
        indent + 1,
      );
    }

    index = parseParagraph(lines, index, ctx, blocks);
  }

  return blocks;
}

/** The raw HTML elements a document may write, for an error message. */
const RAW_HTML_WHITELIST =
  '<br>, <kbd>, <sup>, <sub>, <small>, <mark>, <span class="…"> and a block-level <div class="…">';

/**
 * The props a raw HTML tag may carry. The whitelist is a class attribute on the
 * elements it names and nothing else: an arbitrary attribute would be raw HTML
 * by the back door.
 */
function rawHtmlProps(
  name: string,
  props: Readonly<Record<string, unknown>>,
  where: TextLocation,
  classAllowed: boolean,
  classRequired: boolean,
): Record<string, unknown> {
  for (const key of Object.keys(props)) {
    if (key !== RAW_CLASS_ATTRIBUTE || !classAllowed) {
      throw new MdxError(
        "raw HTML <" + name + "> may only carry a class attribute; " + JSON.stringify(key) + " is not allowed",
        where.line,
        where.column,
      );
    }
  }
  const value = props[RAW_CLASS_ATTRIBUTE];
  if (value === undefined) {
    if (classRequired) {
      throw new MdxError(
        "raw HTML <" + name + "> needs a quoted class attribute, as in <" + name + ' class="note">',
        where.line,
        where.column,
      );
    }
    return {};
  }
  if (typeof value !== "string" || value.trim() === "") {
    throw new MdxError(
      "raw HTML <" + name + '> class must be a non-empty quoted string',
      where.line,
      where.column,
    );
  }
  return { className: value };
}

/** A block component: one tag, possibly multi-line, possibly with block children. */
function parseJsxBlock(
  lines: readonly Line[],
  flat: FlatText,
  index: number,
  ctx: ParseContext,
  blocks: MdxBlock[],
): number {
  const line = lines[index];
  if (line === undefined) {
    return index;
  }
  const offset = flat.offsetOf(index, leadingSpaces(line.text));
  const tag = readTag(flat, offset, ctx);
  const nameAt = flat.locationAt(tag.nameAt);
  let component: string | MdxComponent;
  let props: Readonly<Record<string, unknown>>;
  if (/^[A-Z]/u.test(tag.name)) {
    component = resolveComponent(tag.name, ctx, nameAt);
    props = tag.props;
  } else if (tag.name === RAW_BLOCK_ELEMENT) {
    // Raw HTML at block level: exactly one allowed element, and it must carry a
    // class, because that class is what styles it.
    component = tag.name;
    props = rawHtmlProps(tag.name, tag.props, nameAt, true, true);
    ctx.counts.rawHtml += 1;
  } else {
    throw new MdxError(
      "raw HTML <" + tag.name + "> is not allowed; the raw HTML whitelist is " + RAW_HTML_WHITELIST,
      nameAt.line,
      nameAt.column,
    );
  }

  let childBlocks: MdxBlock[] | undefined;
  let childInline: readonly MdxInline[] | undefined;
  let after = tag.end;
  if (!tag.selfClosing) {
    const scanned = scanChildren(flat, tag.end, tag.name);
    childBlocks = parseBlocks(dedent(flat.linesBetween(tag.end, scanned.childrenEnd)), ctx);
    if (childBlocks.length === 0) {
      throw new MdxError(
        "<" + tag.name + "> has empty children; use /> for a component without children",
        nameAt.line,
        nameAt.column,
      );
    }
    // One paragraph of children is inline children, as the one-line form always
    // was: a component like Code authors its text this way. Anything more (a
    // second paragraph, a list, a nested component) is block children. Raw HTML
    // <div> is a block container, so its children stay blocks.
    const only = childBlocks[0];
    if (
      /^[A-Z]/u.test(tag.name) &&
      childBlocks.length === 1 &&
      only !== undefined &&
      only.type === "paragraph"
    ) {
      childInline = only.inline;
      childBlocks = undefined;
      ctx.counts.inlineChildren += 1;
    } else {
      ctx.counts.blockChildren += 1;
    }
    after = scanned.afterClose;
  }

  const afterLine = flat.lineIndexAt(after);
  const trailing = (lines[afterLine]?.text ?? "").slice(after - flat.offsetOf(afterLine, 0)).trim();
  if (trailing !== "") {
    const where = flat.locationAt(after);
    throw new MdxError("a block component must end its line", where.line, where.column);
  }

  if (childInline !== undefined) {
    blocks.push({ type: "component", name: tag.name, component, props, children: childInline });
  } else if (childBlocks !== undefined) {
    blocks.push({ type: "component", name: tag.name, component, props, blocks: childBlocks });
  } else {
    blocks.push({ type: "component", name: tag.name, component, props });
  }
  return afterLine + 1;
}

/** A brace expression or a comment on a line of its own. */
function parseBraceBlock(
  lines: readonly Line[],
  flat: FlatText,
  index: number,
  ctx: ParseContext,
  blocks: MdxBlock[],
): number {
  const line = lines[index];
  if (line === undefined) {
    return index;
  }
  const offset = flat.offsetOf(index, leadingSpaces(line.text));
  let after: number;
  if (flat.text.startsWith("{/*", offset)) {
    const end = flat.text.indexOf("*/}", offset + 1);
    if (end === -1) {
      throw new MdxError(
        "the MDX comment is not closed with */}",
        line.line,
        leadingSpaces(line.text) + 1,
      );
    }
    after = end + 3;
    ctx.counts.comments += 1;
  } else {
    after = skipBraces(flat.text, offset, flat);
    const inner = flat.text.slice(offset + 1, after - 1);
    if (inner.trim() === "") {
      throw new MdxError("the brace expression is empty", line.line, leadingSpaces(line.text) + 1);
    }
    ctx.counts.expressions += 1;
    if (/\u0060/u.test(inner)) {
      ctx.counts.templateStrings += 1;
    }
    const value = evaluateExpression(inner, flat.locationAt(offset + 1), ctx.env, ctx.report);
    blocks.push({ type: "expression", value });
  }

  const afterLine = flat.lineIndexAt(after);
  const trailing = (lines[afterLine]?.text ?? "").slice(after - flat.offsetOf(afterLine, 0)).trim();
  if (trailing !== "") {
    const where = flat.locationAt(after);
    throw new MdxError(
      "a brace expression on its own line must be the whole line",
      where.line,
      where.column,
    );
  }
  return afterLine + 1;
}

function resolveComponent(name: string, ctx: ParseContext, where: TextLocation): MdxComponent {
  if (!(name in ctx.env)) {
    throw new MdxError("unknown block component <" + name + ">", where.line, where.column);
  }
  const value = ctx.env[name];
  if (!isComponent(value)) {
    throw new MdxError(
      "scope value " + JSON.stringify(name) + " is " + describeValue(value) + ", not a component",
      where.line,
      where.column,
    );
  }
  return value;
}

function parseFence(lines: readonly Line[], start: number, blocks: MdxBlock[]): number {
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

/**
 * An indented code block: four spaces, to the end of the run of indented or
 * blank lines. It cannot interrupt a paragraph (parseParagraph owns that case),
 * so this only runs at the start of a block.
 */
function parseIndentedCode(
  lines: readonly Line[],
  start: number,
  blocks: MdxBlock[],
  ctx: ParseContext,
): number {
  const body: string[] = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    if (isBlank(line.text)) {
      body.push("");
      index += 1;
      continue;
    }
    if (leadingSpaces(line.text) < 4) {
      break;
    }
    body.push(line.text.slice(4));
    index += 1;
  }
  // Trailing blank lines are the blank lines after the block, not its text.
  while (body.length > 0 && body[body.length - 1] === "") {
    body.pop();
  }
  if (body.length === 0) {
    throw new MdxError("the indented code block is empty", lines[start]?.line ?? 1, 1);
  }
  ctx.counts.indentedCodeBlocks += 1;
  blocks.push({ type: "code", lang: "", text: body.join("\n") });
  return index;
}

function parseBlockquote(
  lines: readonly Line[],
  start: number,
  ctx: ParseContext,
  blocks: MdxBlock[],
): number {
  const inner: Line[] = [];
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
  const innerBlocks = parseBlocks(inner, ctx);
  if (innerBlocks.length === 0) {
    throw new MdxError("blockquote has no content", lines[start]?.line ?? 1, 1);
  }
  blocks.push({ type: "blockquote", blocks: innerBlocks });
  return index;
}

function isTableStart(lines: readonly Line[], index: number): boolean {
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

function splitRow(line: Line, label: string, ctx: ParseContext): { inline: MdxInline[] }[] {
  const text = line.text;
  const cells: { start: number; end: number }[] = [];
  let start = 0;
  let inCode = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at] ?? "";
    if (char === "\\") {
      // An escaped character is never a cell boundary: \| is a literal pipe.
      at += 1;
      continue;
    }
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
    return {
      inline: parseInline(
        value,
        { line: line.line, column: line.column + cell.start + trimStart },
        ctx,
      ),
    };
  });
}

function cells(count: number): string {
  return count === 1 ? "1 cell" : count + " cells";
}

function parseTable(
  lines: readonly Line[],
  start: number,
  ctx: ParseContext,
  blocks: MdxBlock[],
): number {
  const header = lines[start];
  const delimiter = lines[start + 1];
  if (header === undefined || delimiter === undefined) {
    return start;
  }
  const align = tableAlign(delimiter.text);
  if (align === undefined) {
    return start;
  }
  const head = splitRow(header, "table header", ctx).map((cell) => cell.inline);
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
    const row = splitRow(line, "table row", ctx).map((cell) => cell.inline);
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

/**
 * One list marker: what kind, how far it is indented, and where its content
 * starts. markerWidth is the marker plus the space after it, so contentIndent
 * is the column a continuation line has to reach.
 */
function listItem(
  text: string,
): { ordered: boolean; indent: number; markerWidth: number; content: string; column: number } | undefined {
  const bullet = bulletPattern.exec(text);
  if (bullet !== null) {
    const indent = (bullet[1] ?? "").length;
    return {
      ordered: false,
      indent,
      markerWidth: 2,
      content: bullet[3] ?? "",
      column: indent + 3,
    };
  }
  const ordered = orderedPattern.exec(text);
  if (ordered !== null) {
    const indent = (ordered[1] ?? "").length;
    const markerWidth = (ordered[2] ?? "").length + 2;
    return {
      ordered: true,
      indent,
      markerWidth,
      content: ordered[3] ?? "",
      column: indent + markerWidth + 1,
    };
  }
  return undefined;
}

/**
 * A list at any depth. An item owns its own line and every line indented to
 * its content column: a continuation line joins its paragraph, and a deeper
 * marker is a nested list, which parses recursively because the item body is
 * dedented and parsed as blocks.
 */
function parseList(
  lines: readonly Line[],
  start: number,
  ctx: ParseContext,
  blocks: MdxBlock[],
): number {
  const first = lines[start];
  const firstItem = first === undefined ? undefined : listItem(first.text);
  if (first === undefined || firstItem === undefined) {
    return start;
  }
  const orderedList = firstItem.ordered;
  const baseIndent = firstItem.indent;
  const contentIndent = baseIndent + firstItem.markerWidth;
  const items: MdxListItem[] = [];
  let index = start;

  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    if (isBlank(line.text)) {
      // A blank line between two items of this list is a loose list, not the
      // end of it; a blank line before an indented continuation stays inside
      // the item.
      let next = index + 1;
      while (next < lines.length && isBlank(lines[next]?.text ?? "")) {
        next += 1;
      }
      const after = lines[next];
      if (after === undefined) {
        index = next;
        break;
      }
      const afterItem = listItem(after.text);
      if (afterItem !== undefined && afterItem.indent >= baseIndent) {
        index = next;
        continue;
      }
      if (afterItem === undefined && leadingSpaces(after.text) >= contentIndent) {
        index = next;
        continue;
      }
      break;
    }
    const item = listItem(line.text);
    if (item !== undefined && (item.ordered !== orderedList || item.indent < baseIndent)) {
      break;
    }
    if (item !== undefined && item.indent > baseIndent) {
      throw new MdxError(
        "this item is indented deeper than its list; indent it under its parent item",
        line.line,
        item.indent + 1,
      );
    }
    if (item === undefined) {
      break;
    }
    const content = item.content.trim();
    if (content === "") {
      throw new MdxError("list item has no text", line.line, item.column);
    }

    const body: Line[] = [{ text: item.content, line: line.line, column: item.column }];
    index += 1;
    while (index < lines.length) {
      const inner = lines[index];
      if (inner === undefined) {
        break;
      }
      if (isBlank(inner.text)) {
        let next = index + 1;
        while (next < lines.length && isBlank(lines[next]?.text ?? "")) {
          next += 1;
        }
        const after = lines[next];
        if (after === undefined) {
          break;
        }
        const afterItem = listItem(after.text);
        if (afterItem !== undefined && afterItem.indent > baseIndent) {
          body.push({ text: "", line: inner.line, column: inner.column });
          index = next;
          continue;
        }
        if (afterItem === undefined && leadingSpaces(after.text) >= contentIndent) {
          body.push({ text: "", line: inner.line, column: inner.column });
          index = next;
          continue;
        }
        break;
      }
      const innerItem = listItem(inner.text);
      if (innerItem !== undefined) {
        if (innerItem.indent === baseIndent || innerItem.indent < baseIndent) {
          break;
        }
        if (innerItem.indent < contentIndent) {
          throw new MdxError(
            "a nested list item must be indented to its parent item's text, not between the marker and the text",
            inner.line,
            innerItem.indent + 1,
          );
        }
        body.push({
          text: inner.text.slice(contentIndent),
          line: inner.line,
          column: inner.column + contentIndent,
        });
        index += 1;
        continue;
      }
      if (leadingSpaces(inner.text) >= contentIndent) {
        body.push({
          text: inner.text.slice(contentIndent),
          line: inner.line,
          column: inner.column + contentIndent,
        });
        index += 1;
        continue;
      }
      break;
    }

    const bodyBlocks = parseBlocks(body, ctx);
    const firstBlock = bodyBlocks[0];
    if (firstBlock === undefined) {
      throw new MdxError("list item has no text", line.line, item.column);
    }
    if (firstBlock.type !== "paragraph") {
      throw new MdxError(
        "a list item must start with its text, then whatever is nested under it",
        line.line,
        item.column,
      );
    }
    const nested = bodyBlocks.slice(1);
    if (body.length > 1) {
      ctx.counts.listContinuations += 1;
    }
    if (nested.some((block) => block.type === "list")) {
      ctx.counts.nestedLists += 1;
    }
    if (nested.length === 0) {
      items.push({ inline: firstBlock.inline });
    } else {
      items.push({ inline: firstBlock.inline, blocks: nested });
    }
  }

  const next = lines[index];
  if (next !== undefined && !isBlank(next.text) && !startsBlock(lines, index)) {
    throw new MdxError(
      "a list item cannot continue on the next line without indentation; indent the continuation under the item or separate the list with a blank line",
      next.line,
      leadingSpaces(next.text) + 1,
    );
  }

  blocks.push({ type: "list", ordered: orderedList, items });
  return index;
}

function parseParagraph(
  lines: readonly Line[],
  start: number,
  ctx: ParseContext,
  blocks: MdxBlock[],
): number {
  const collected: Line[] = [];
  let index = start;

  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined || isBlank(line.text)) {
      break;
    }
    // A = or - run directly under text is the heading underline, so it ends
    // the paragraph as a heading rather than as a rule.
    if (collected.length > 0 && (setextEqualsPattern.test(line.text) || setextDashPattern.test(line.text))) {
      const text = collected.map((entry) => entry.text.trim()).join(" ");
      const depth = setextEqualsPattern.test(line.text) ? 1 : 2;
      ctx.counts.setextHeadings += 1;
      blocks.push({ type: "heading", depth, text, id: slug(text) });
      return index + 1;
    }
    if (collected.length === 0 && setextEqualsPattern.test(line.text)) {
      throw new MdxError(
        "a setext heading underline needs a line of text above it",
        line.line,
        leadingSpaces(line.text) + 1,
      );
    }
    if (collected.length > 0 && startsBlock(lines, index)) {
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
    inline.push(...parseInline(value, { line: line.line, column: line.column + indent }, ctx));
  }
  blocks.push({ type: "paragraph", inline });
  return index;
}

// ---------------------------------------------------------------------------
// Inline
// ---------------------------------------------------------------------------

/**
 * The src an img is rendered with. An absolute path, a URL, a data: URL or a
 * fragment is already usable and stays as written; a relative one is the
 * loader's to resolve, and a compile given no loader says so rather than
 * shipping a broken path.
 */
function resolveImageSource(src: string, ctx: ParseContext, where: TextLocation): string {
  if (!isRelativeAssetSource(src)) {
    return src;
  }
  const resolved = ctx.assets?.[src];
  if (resolved !== undefined) {
    return resolved;
  }
  throw new MdxError(
    "cannot resolve image " +
      JSON.stringify(src) +
      ": " +
      (ctx.assets === undefined
        ? "this compile was given no asset loader for it"
        : "the loader has no entry for it"),
    where.line,
    where.column,
  );
}

function parseInline(text: string, location: TextLocation, ctx: ParseContext): MdxInline[] {
  // One line, so a single-line FlatText gives every offset a real location.
  const flat = new FlatText([{ text, line: location.line, column: location.column }]);
  const runs: MdxInline[] = [];
  let plain = "";
  let at = 0;

  const where = (offset: number): number => location.column + offset;
  const flush = (): void => {
    if (plain !== "") {
      runs.push({ type: "text", text: plain });
      plain = "";
    }
  };

  while (at < text.length) {
    const char = text[at] ?? "";
    const rest = text.slice(at);

    if (char === "\\") {
      const escaped = text[at + 1] ?? "";
      if (!ESCAPABLE.has(escaped)) {
        throw new MdxError(
          "a backslash escape needs an ASCII punctuation character after it, not " +
            describeValue(escaped),
          location.line,
          where(at),
        );
      }
      ctx.counts.escapes += 1;
      plain += escaped;
      at += 2;
      continue;
    }

    if (char === BACKTICK) {
      const close = text.indexOf(BACKTICK, at + 1);
      if (close === -1) {
        throw new MdxError("inline code is not closed", location.line, where(at));
      }
      const value = text.slice(at + 1, close);
      if (value === "") {
        throw new MdxError("inline code is empty", location.line, where(at));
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
          throw new MdxError("bold is not closed", location.line, where(at));
        }
        const value = text.slice(at + 2, close);
        if (value === "") {
          throw new MdxError("bold is empty", location.line, where(at));
        }
        assertPlainSpan(value, "bold", location.line, where(at + 2));
        flush();
        runs.push({ type: "strong", text: value });
        at = close + 2;
        continue;
      }
      const close = text.indexOf("*", at + 1);
      if (close === -1) {
        throw new MdxError("italic is not closed", location.line, where(at));
      }
      const value = text.slice(at + 1, close);
      if (value === "") {
        throw new MdxError("italic is empty", location.line, where(at));
      }
      assertPlainSpan(value, "italic", location.line, where(at + 1));
      flush();
      runs.push({ type: "em", text: value });
      at = close + 1;
      continue;
    }

    if (char === "!" && (text[at + 1] ?? "") === "[") {
      const image = imagePattern.exec(rest);
      if (image === null) {
        throw new MdxError(
          "malformed image; use ![alt](src) with no spaces in the src",
          location.line,
          where(at),
        );
      }
      const alt = image[1] ?? "";
      const source = image[2] ?? "";
      assertPlainSpan(alt, "image alt text", location.line, where(at + 2));
      ctx.counts.images += 1;
      flush();
      runs.push({
        type: "image",
        alt,
        src: resolveImageSource(source, ctx, { line: location.line, column: where(at) }),
      });
      at += image[0].length;
      continue;
    }

    if (char === "[") {
      if ((text[at + 1] ?? "") === "^") {
        const reference = footnoteReferencePattern.exec(rest);
        if (reference === null) {
          throw new MdxError(
            "malformed footnote reference; use [^label] with a [^label]: text definition",
            location.line,
            where(at),
          );
        }
        const label = reference[1] ?? "";
        const definition = ctx.footnotes.get(label);
        if (definition === undefined) {
          throw new MdxError(
            "unknown footnote [^" +
              label +
              "]; add a definition like [^" +
              label +
              "]: text",
            location.line,
            where(at),
          );
        }
        ctx.counts.footnotes += 1;
        flush();
        runs.push({ type: "footnoteRef", label, number: definition.number });
        at += reference[0].length;
        continue;
      }
      const match = /^\[([^\]]*)\]\(([^)\s]+)\)/u.exec(rest);
      if (match !== null) {
        const label = match[1] ?? "";
        const href = match[2] ?? "";
        if (label === "") {
          throw new MdxError("link text is empty", location.line, where(at));
        }
        assertPlainSpan(label, "link text", location.line, where(at + 1));
        flush();
        runs.push({ type: "link", text: label, href });
        at += match[0].length;
        continue;
      }
      const reference = /^\[([^\]]+)\]\[([^\]]*)\]/u.exec(rest);
      if (reference !== null) {
        const label = reference[1] ?? "";
        const target = (reference[2] ?? "") === "" ? label : (reference[2] ?? "");
        const href = ctx.references.get(target.trim().toLowerCase());
        if (href === undefined) {
          throw new MdxError(
            "unknown reference link [" + target + "]; add a definition like [" + target + "]: <url>",
            location.line,
            where(at),
          );
        }
        assertPlainSpan(label, "link text", location.line, where(at + 1));
        ctx.counts.referenceLinks += 1;
        flush();
        runs.push({ type: "link", text: label, href });
        at += reference[0].length;
        continue;
      }
      if (rest.includes("](") || rest.includes("][")) {
        throw new MdxError(
          "malformed link; use [text](href) with no spaces, or [text][ref] with a definition",
          location.line,
          where(at),
        );
      }
      plain += char;
      at += 1;
      continue;
    }

    if (char === "{") {
      if (text.startsWith("{/*", at)) {
        const end = text.indexOf("*/}", at + 1);
        if (end === -1) {
          throw new MdxError("the MDX comment is not closed with */}", location.line, where(at));
        }
        ctx.counts.comments += 1;
        at = end + 3;
        continue;
      }
      const end = skipBraces(text, at, flat);
      const inner = text.slice(at + 1, end - 1);
      if (inner.trim() === "") {
        throw new MdxError("the brace expression is empty", location.line, where(at));
      }
      ctx.counts.expressions += 1;
      if (inner.includes(BACKTICK)) {
        ctx.counts.templateStrings += 1;
      }
      flush();
      runs.push({ type: "expression", value: evaluateExpression(inner, flat.locationAt(at + 1), ctx.env, ctx.report) });
      at = end;
      continue;
    }

    if (char === "<") {
      const element = parseInlineElement(text, at, flat, ctx);
      flush();
      runs.push(element.run);
      at = element.next;
      continue;
    }

    if (char === "~" && (text[at + 1] ?? "") === "~") {
      const close = text.indexOf("~~", at + 2);
      if (close === -1) {
        throw new MdxError("strikethrough is not closed with ~~", location.line, where(at));
      }
      const value = text.slice(at + 2, close);
      if (value === "") {
        throw new MdxError("strikethrough is empty", location.line, where(at));
      }
      assertPlainSpan(value, "strikethrough", location.line, where(at + 2));
      ctx.counts.strikethroughs += 1;
      flush();
      runs.push({ type: "strike", text: value });
      at = close + 2;
      continue;
    }

    plain += char;
    at += 1;
  }

  flush();
  return runs;
}

/** One inline JSX element: an intrinsic element or a scope component. */
function parseInlineElement(
  text: string,
  at: number,
  flat: FlatText,
  ctx: ParseContext,
): { run: MdxInline; next: number } {
  const tag = readTag(flat, at, ctx);
  ctx.counts.inlineElements += 1;
  const nameAt = flat.locationAt(tag.nameAt);
  let component: string | MdxComponent;
  let props: Readonly<Record<string, unknown>>;
  if (/^[A-Z]/u.test(tag.name)) {
    component = resolveComponent(tag.name, ctx, nameAt);
    props = tag.props;
  } else if (tag.name === RAW_BLOCK_ELEMENT) {
    throw new MdxError(
      "raw HTML <div> is block-level; write it on a line of its own with a class",
      nameAt.line,
      nameAt.column,
    );
  } else if (INLINE_ELEMENTS.has(tag.name)) {
    component = tag.name;
    props = rawHtmlProps(
      tag.name,
      tag.props,
      nameAt,
      RAW_CLASS_ELEMENTS.has(tag.name),
      false,
    );
    ctx.counts.rawHtml += 1;
    if (tag.name === "br") {
      // br is void in HTML and content writes it without a closing tag.
      return {
        run: { type: "element", name: tag.name, component, props, children: [] },
        next: tag.end,
      };
    }
  } else {
    throw new MdxError(
      "raw HTML <" +
        tag.name +
        "> is not allowed; the raw HTML whitelist is " +
        RAW_HTML_WHITELIST,
      nameAt.line,
      nameAt.column,
    );
  }

  if (tag.selfClosing) {
    return {
      run: { type: "element", name: tag.name, component, props, children: [] },
      next: tag.end,
    };
  }

  const closing = "</" + tag.name + ">";
  const close = text.indexOf(closing, tag.end);
  if (close === -1) {
    throw new MdxError(
      "an inline element must be closed on the same line with " + closing,
      nameAt.line,
      nameAt.column,
    );
  }
  const inner = text.slice(tag.end, close);
  const children =
    inner.trim() === ""
      ? []
      : parseInline(inner.trim(), flat.locationAt(tag.end + leadingSpaces(inner)), ctx);
  return {
    run: { type: "element", name: tag.name, component, props, children },
    next: close + closing.length,
  };
}

function assertPlainSpan(value: string, kind: string, line: number, column: number): void {
  for (const marker of ["*", BACKTICK, "[", "<", "~"]) {
    const at = value.indexOf(marker);
    if (at !== -1) {
      throw new MdxError("inline markup inside " + kind + " is not supported", line, column + at);
    }
  }
}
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
 * The selected tab, for the panels inside one <Tabs>. It is a context rather
 * than a prop because the panels are authored as block children: the Tabs
 * element does not know which panels it has until it renders, and a panel is
 * still a block component the content writes.
 */
const TabSelection = createContext<{ readonly active: string; readonly select: (id: string) => void } | undefined>(
  undefined,
);

/**
 * A tab set whose panels are block children: the reference docs author
 * framework-specific content this way. The panels stay mounted and are hidden
 * rather than removed, so a panel's markup is in the prerendered page too.
 */
function Tabs(props: ScopeProps): ReactNode {
  const items = arrayProp<Record<string, unknown>>(props, "items");
  const first = items[0];
  const [active, setActive] = useState(typeof first?.id === "string" ? first.id : "");
  const selection = { active, select: setActive };
  return createElement(
    TabSelection.Provider,
    { value: selection },
    createElement(
      "div",
      { className: "tabs" },
      createElement(
        "div",
        {
          role: "tablist",
          className: "tabs-list",
          style: {
            display: "flex",
            flexWrap: "wrap",
            gap: "1rem",
            borderBottom: "1px solid var(--ui-docs-border, #d8d8d8)",
            marginBottom: "0.75rem",
          },
        },
        items.map((item, at) => {
          const id = String(item.id ?? "");
          const selected = id === active;
          return createElement(
            "button",
            {
              key: id === "" ? String(at) : id,
              type: "button",
              role: "tab",
              id: "tab-" + id,
              "aria-selected": selected,
              "aria-controls": "tab-panel-" + id,
              tabIndex: selected ? 0 : -1,
              onClick: () => setActive(id),
              style: {
                appearance: "none",
                background: "none",
                border: "0",
                borderBottom: selected ? "2px solid currentColor" : "2px solid transparent",
                padding: "0.4rem 0.1rem",
                marginBottom: "-1px",
                font: "inherit",
                cursor: "pointer",
                opacity: selected ? 1 : 0.65,
              },
            },
            String(item.label ?? id),
          );
        }),
      ),
      childrenOf(props),
    ),
  );
}

/** One panel of a <Tabs>. Without a Tabs around it, it is always visible. */
function TabPanel(props: ScopeProps): ReactNode {
  const id = stringProp(props, "id") ?? "";
  const selection = useContext(TabSelection);
  const active = selection === undefined || selection.active === id;
  return createElement(
    "div",
    {
      className: "tab-panel",
      role: "tabpanel",
      id: "tab-panel-" + id,
      "aria-labelledby": "tab-" + id,
      hidden: !active,
    },
    childrenOf(props),
  );
}

/**
 * The scope a document is compiled against. Names are block components; the
 * lower-case entries are the values the Authoring page passes as bare
 * identifiers and brace expressions, so the expression grammar is exercised by
 * real content.
 */
/**
 * A class a document can construct with new and test with instanceof. It renders
 * nothing; it exists so the expression grammar the Authoring page documents is
 * exercised by a real constructor from the scope, not by a global like Date.
 */
class Plan {
  readonly steps: number;

  constructor(steps: number) {
    this.steps = steps;
  }

  describe(): string {
    return this.steps === 1 ? "1 step" : this.steps + " steps";
  }
}

/** A function to spread arguments into, so a call with ... is exercised. */
function describeList(...items: readonly unknown[]): string {
  return items.map((item) => String(item)).join(" · ");
}

export const docsScope: MdxScope = Object.freeze({
  Callout,
  SpecList,
  TypeTable,
  DataAttributes,
  ComponentGrid,
  ExampleRef,
  KeyTable,
  Code,
  Tabs,
  TabPanel,
  tabItems: [
    { id: "react", label: "React" },
    { id: "web", label: "Web components" },
  ],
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
  Plan,
  describeList,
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
        block.items.map((item, at) =>
          createElement(
            "li",
            { key: at },
            renderInline(item.inline),
            item.blocks === undefined ? null : renderMdx(item.blocks),
          ),
        ),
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
      if (block.blocks !== undefined) {
        return createElement(block.component, props, renderMdx(block.blocks));
      }
      if (block.children === undefined) {
        return createElement(block.component, props);
      }
      return createElement(block.component, props, renderInline(block.children));
    }
    case "footnotes":
      return createElement(
        "section",
        { key, className: "footnotes", role: "doc-endnotes" },
        createElement(
          "ol",
          null,
          block.items.map((item) =>
            createElement(
              "li",
              { key: item.label, id: "fn-" + item.number, value: item.number },
              renderInline(item.inline),
              " ",
              createElement(
                "a",
                {
                  href: "#fnref-" + item.number,
                  className: "footnote-backref",
                  "aria-label": "Back to the reference for footnote " + item.number,
                },
                "\u21a9",
              ),
            ),
          ),
        ),
      );
    case "expression":
      // The expression evaluated to a node (or a list of them) at compile time.
      // A fragment carries the position key so a list stays a list.
      return createElement(Fragment, { key }, block.value as ReactNode);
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
      case "strike":
        return createElement("del", { key: at }, run.text);
      case "link":
        return createElement("a", { key: at, href: run.href }, run.text);
      case "image":
        return createElement("img", { key: at, src: run.src, alt: run.alt, className: "mdx-image" });
      case "footnoteRef":
        return createElement(
          "sup",
          { key: at, className: "footnote-ref" },
          createElement(
            "a",
            {
              href: "#fn-" + run.number,
              id: "fnref-" + run.number,
              "aria-label": "Footnote " + run.number,
            },
            String(run.number),
          ),
        );
      case "expression":
        return createElement(Fragment, { key: at }, run.value as ReactNode);
      case "element":
        return createElement(
          run.component,
          { key: at, ...run.props },
          run.children.length === 0 ? undefined : renderInline(run.children),
        );
    }
  });
}

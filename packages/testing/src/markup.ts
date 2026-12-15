// Markup as data: a serialiser for the kit's description trees and a parser
// for the HTML they produce.
//
// Tests need to assert a component's shape, not a string of the whole tree. A
// parsed tree is compared structurally, and rendering it back is what makes a
// serialiser testable: a round trip through parse() and renderMarkup() proves
// the escaping, void elements and boolean attributes agree with themselves.
//
// The parser intentionally covers the subset renderMarkup() emits. It is not a
// browser HTML parser: no comments, no raw-text elements, no error recovery. A
// stricter parser is the right tool here because a malformed fixture should
// fail at the fixture.
//
// @stable — follows semver.

import type { Description } from "@bevelo/core";

/** A parsed element. Structurally compatible with core's Description, so a
 * parsed tree can be rendered again. */
export interface MarkupNode {
  readonly tag: string;
  /** Attribute values; a boolean attribute is the empty string. */
  readonly attrs?: Readonly<Record<string, string>>;
  readonly children?: readonly (MarkupNode | string)[];
}

/** Raised by parseMarkup, with the offset where the markup stopped making sense. */
export class MarkupParseError extends Error {
  /** Zero-based offset into the input. */
  readonly index: number;

  constructor(message: string, index: number) {
    super(`parseMarkup: ${message} at index ${index}`);
    this.name = "MarkupParseError";
    this.index = index;
  }
}

const VOID_ELEMENTS = /* @__PURE__ */ new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const TAG_PATTERN = /^[A-Za-z][A-Za-z0-9._:-]*$/u;
const ATTRIBUTE_PATTERN = /^[A-Za-z_:][A-Za-z0-9._:-]*$/u;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: "\u00a0",
  quot: '"',
};

/** The fields renderMarkup reads. Both Description and MarkupNode fit it. */
interface MarkupShape {
  readonly tag: string;
  readonly attrs?: Readonly<Record<string, string | number | boolean | null | undefined>>;
  readonly children?: readonly (MarkupShape | string | number | null | undefined | false)[];
}

function escapeText(value: string): string {
  return value.replace(/[&<>]/gu, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      default:
        return "&gt;";
    }
  });
}

function escapeAttribute(value: string): string {
  return value.replace(/[&<>"]/gu, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      default:
        return "&quot;";
    }
  });
}

function renderNode(node: MarkupShape, out: string[]): void {
  if (!TAG_PATTERN.test(node.tag)) {
    throw new TypeError(`renderMarkup: invalid element name "${node.tag}"`);
  }
  out.push("<", node.tag);
  for (const [name, value] of Object.entries(node.attrs ?? {})) {
    if (!ATTRIBUTE_PATTERN.test(name)) {
      throw new TypeError(`renderMarkup: invalid attribute name "${name}" on <${node.tag}>`);
    }
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (value === true) {
      // The renderer writes a boolean attribute as the empty string, which is
      // how HTML serialises it as well.
      out.push(" ", name, '=""');
      continue;
    }
    out.push(" ", name, '="', escapeAttribute(String(value)), '"');
  }

  const children = node.children ?? [];
  const hasChildren = children.some(
    (child) => child !== null && child !== undefined && child !== false,
  );
  if (VOID_ELEMENTS.has(node.tag.toLowerCase())) {
    if (hasChildren) {
      throw new TypeError(`renderMarkup: void element <${node.tag}> cannot have children`);
    }
    out.push(">");
    return;
  }

  out.push(">");
  for (const child of children) {
    if (typeof child === "string") {
      out.push(escapeText(child));
      continue;
    }
    if (typeof child === "number") {
      out.push(escapeText(String(child)));
      continue;
    }
    if (typeof child === "object" && child !== null) {
      renderNode(child, out);
    }
  }
  out.push("</", node.tag, ">");
}

/**
 * Serialises a description tree (or a parsed tree) to HTML.
 *
 * Attributes are written in object order, booleans as `name=""`, and false,
 * null and undefined are omitted — the same rules the renderer applies. Void
 * elements get no closing tag and reject children, because a description that
 * puts children inside <br> has no HTML representation.
 */
export function renderMarkup(description: Description | MarkupNode): string {
  const out: string[] = [];
  renderNode(description, out);
  return out.join("");
}

function decodeEntities(value: string): string {
  return value.replace(
    /&(#(?:x[0-9A-Fa-f]+|[0-9]+)|[A-Za-z][A-Za-z0-9]*);/gu,
    (whole: string, body: string): string => {
      if (body.startsWith("#")) {
        const hexadecimal = body.charAt(1) === "x" || body.charAt(1) === "X";
        const digits = body.slice(hexadecimal ? 2 : 1);
        const code = Number.parseInt(digits, hexadecimal ? 16 : 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) {
          return whole;
        }
        return String.fromCodePoint(code);
      }
      return NAMED_ENTITIES[body] ?? whole;
    },
  );
}

function makeNode(
  tag: string,
  attrs: Record<string, string>,
  children: readonly (MarkupNode | string)[],
): MarkupNode {
  const node: {
    tag: string;
    attrs?: Record<string, string>;
    children?: (MarkupNode | string)[];
  } = { tag };
  if (Object.keys(attrs).length > 0) {
    node.attrs = attrs;
  }
  if (children.length > 0) {
    node.children = [...children];
  }
  return node;
}

class MarkupParser {
  private readonly source: string;
  private index = 0;

  constructor(source: string) {
    this.source = source;
  }

  parse(): MarkupNode {
    this.skipWhitespace();
    if (this.atEnd()) {
      this.fail("expected an element, found end of markup");
    }
    const node = this.parseElement();
    this.skipWhitespace();
    if (!this.atEnd()) {
      this.fail("unexpected content after the root element");
    }
    return node;
  }

  private atEnd(): boolean {
    return this.index >= this.source.length;
  }

  private charAt(offset = 0): string {
    return this.source.charAt(this.index + offset);
  }

  private fail(message: string): never {
    throw new MarkupParseError(message, this.index);
  }

  private skipWhitespace(): void {
    while (!this.atEnd() && /\s/u.test(this.charAt())) {
      this.index += 1;
    }
  }

  private readName(kind: string): string {
    const match = this.source.slice(this.index).match(/^[A-Za-z_:][A-Za-z0-9._:-]*/u);
    if (match === null) {
      this.fail(`expected ${kind}`);
    }
    const name = match[0] ?? "";
    this.index += name.length;
    return name;
  }

  private parseElement(): MarkupNode {
    if (this.charAt() !== "<") {
      this.fail('expected "<"');
    }
    this.index += 1;
    if (this.charAt() === "/") {
      this.fail("unexpected closing tag");
    }
    const tag = this.readName("an element name");
    const attrs: Record<string, string> = {};
    let selfClosing = false;

    for (;;) {
      this.skipWhitespace();
      if (this.atEnd()) {
        this.fail(`unterminated <${tag}>`);
      }
      const character = this.charAt();
      if (character === ">") {
        this.index += 1;
        break;
      }
      if (character === "/" && this.charAt(1) === ">") {
        this.index += 2;
        selfClosing = true;
        break;
      }
      const name = this.readName("an attribute name");
      this.skipWhitespace();
      let value = "";
      if (this.charAt() === "=") {
        this.index += 1;
        this.skipWhitespace();
        value = this.readAttributeValue(tag, name);
      }
      attrs[name] = value;
    }

    const isVoid = VOID_ELEMENTS.has(tag.toLowerCase());
    if (selfClosing && !isVoid) {
      // A browser ignores the slash and keeps the element open, which would
      // make a fixture parse differently here than in the browser; refusing it
      // points at the fixture instead of hiding the difference.
      this.fail(`self-closing <${tag}> is not valid HTML`);
    }
    if (isVoid || selfClosing) {
      return makeNode(tag, attrs, []);
    }

    const children: (MarkupNode | string)[] = [];
    for (;;) {
      if (this.atEnd()) {
        this.fail(`unclosed <${tag}>`);
      }
      if (this.charAt() === "<" && this.charAt(1) === "/") {
        this.index += 2;
        const closing = this.readName("a closing tag name");
        this.skipWhitespace();
        if (this.charAt() !== ">") {
          this.fail(`expected ">" after </${closing}>`);
        }
        this.index += 1;
        if (closing.toLowerCase() !== tag.toLowerCase()) {
          this.fail(`closing tag </${closing}> does not match <${tag}>`);
        }
        return makeNode(tag, attrs, children);
      }
      if (this.charAt() === "<") {
        children.push(this.parseElement());
        continue;
      }
      children.push(this.readText());
    }
  }

  private readAttributeValue(tag: string, name: string): string {
    const quote = this.charAt();
    if (quote === '"' || quote === "'") {
      this.index += 1;
      const start = this.index;
      while (!this.atEnd() && this.charAt() !== quote) {
        this.index += 1;
      }
      if (this.atEnd()) {
        this.fail(`unterminated value for attribute "${name}" on <${tag}>`);
      }
      const raw = this.source.slice(start, this.index);
      this.index += 1;
      return decodeEntities(raw);
    }
    const start = this.index;
    while (!this.atEnd()) {
      const character = this.charAt();
      if (/\s/u.test(character) || character === ">") {
        break;
      }
      this.index += 1;
    }
    return decodeEntities(this.source.slice(start, this.index));
  }

  private readText(): string {
    const start = this.index;
    while (!this.atEnd() && this.charAt() !== "<") {
      this.index += 1;
    }
    return decodeEntities(this.source.slice(start, this.index));
  }
}

/**
 * Parses markup produced by renderMarkup (or a hand-written fixture in the same
 * subset) into a tree that can be compared structurally and rendered again.
 *
 * Text outside the root element is ignored only while it is whitespace; a
 * second root is an error, because that usually means a fixture was pasted
 * wrong rather than that the test wanted a fragment.
 */
export function parseMarkup(html: string): MarkupNode {
  return new MarkupParser(html).parse();
}

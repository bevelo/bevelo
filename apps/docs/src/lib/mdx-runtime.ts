import { createElement } from "react";
import type { ComponentType, ReactNode } from "react";

/**
 * The evaluator behind the docs MDX compiler: everything a document can name
 * that is not markdown.
 *
 * mdx.ts owns the document grammar (headings, lists, JSX blocks, inline spans).
 * This module owns the three things that grammar defers to:
 *
 *  1. The expression language in a brace: literals, arrays and objects,
 *     template strings, member access and calls, arrow functions and JSX,
 *     evaluated against a scope rather than through new Function. Content is
 *     compiled at build time from this repository, so this is an authoring
 *     convenience with a deliberately small surface, not a sandbox for
 *     untrusted input - but there is still no path from an expression to
 *     window, document, fetch, Function or the prototype chain.
 *  2. The module scope: import and export statements, the bindings they
 *     contribute, and the loader contract the Vite plugin and check-mdx.mjs
 *     both satisfy by resolving relative specifiers to real module namespaces.
 *  3. Module emission: turning one .mdx file into an ES module (the Vite
 *     plugin's transform and the validator's fixture check use the same code).
 *
 * No JSX syntax of its own: this file is loaded by plain Node in check-mdx.mjs
 * through the TypeScript transform, and by the Vite plugin through Vite's.
 */

/** One source line, with where its content starts in the file. */
export interface SourceLine {
  readonly text: string;
  /** 1-based line in the original document. */
  readonly line: number;
  /** 1-based column of text[0] in the original document. */
  readonly column: number;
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

/** A value as an error message should name it. */
export function describeValue(value: unknown): string {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "an array";
  }
  if (value === null) {
    return "null";
  }
  if (typeof value === "function") {
    return value.name === "" ? "a function" : "the function " + JSON.stringify(value.name);
  }
  return typeof value;
}

/** A location inside a possibly multi-line slice of source text. */
export interface TextLocation {
  readonly line: number;
  readonly column: number;
}

/**
 * The location of one character offset in a slice that started at
 * [line, column]. A slice may run over several lines (a prop expression in a
 * multi-line tag), so the column resets after each newline.
 */
export function locate(text: string, offset: number, start: TextLocation): TextLocation {
  let line = start.line;
  let column = start.column;
  let at = 0;
  while (at < offset) {
    const char = text[at] ?? "";
    at += 1;
    if (char === "\n") {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

// ---------------------------------------------------------------------------
// The inline elements content may write, and the properties an expression
// may not read
// ---------------------------------------------------------------------------

/**
 * The lower-case elements a document may write inline: the HTML the docs
 * content uses inside prose. Everything else lower-case is raw HTML and still
 * an error, because rendering arbitrary HTML is a different trust decision.
 */
export const INLINE_ELEMENTS: ReadonlySet<string> = new Set([
  "a",
  "b",
  "br",
  "code",
  "em",
  "i",
  "kbd",
  "mark",
  "s",
  "samp",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "u",
  "var",
]);

/**
 * Properties an expression may not read. Reading constructor is the shortest
 * route from any value back to Function, which would defeat the whole point of
 * evaluating against a scope instead of through new Function; the rest are the
 * reflection handles that lead to the same place.
 */
const FORBIDDEN: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "caller",
  "callee",
  "arguments",
]);

/** The evaluation environment: a null-prototype chain of bindings. */
type Env = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Expression nodes
// ---------------------------------------------------------------------------

/**
 * One node of a parsed expression. Parsing is separate from evaluation so the
 * compiler can parse at build time and still evaluate against a scope.
 */
export type ExpressionNode =
  | { readonly kind: "literal"; readonly value: unknown; readonly at: number }
  | { readonly kind: "identifier"; readonly name: string; readonly at: number }
  | {
      readonly kind: "member";
      readonly object: ExpressionNode;
      readonly property: string;
      readonly at: number;
    }
  | {
      readonly kind: "index";
      readonly object: ExpressionNode;
      readonly property: ExpressionNode;
      readonly at: number;
    }
  | {
      readonly kind: "call";
      readonly callee: ExpressionNode;
      readonly args: readonly ExpressionNode[];
      readonly at: number;
    }
  | { readonly kind: "array"; readonly items: readonly ExpressionNode[]; readonly at: number }
  | {
      readonly kind: "object";
      readonly entries: readonly { readonly key: string; readonly value: ExpressionNode }[];
      readonly at: number;
    }
  | {
      readonly kind: "template";
      readonly parts: readonly string[];
      readonly expressions: readonly ExpressionNode[];
      readonly at: number;
    }
  | {
      readonly kind: "unary";
      readonly op: "!" | "-";
      readonly arg: ExpressionNode;
      readonly at: number;
    }
  | {
      readonly kind: "binary";
      readonly op: string;
      readonly left: ExpressionNode;
      readonly right: ExpressionNode;
      readonly at: number;
    }
  | {
      readonly kind: "conditional";
      readonly test: ExpressionNode;
      readonly then: ExpressionNode;
      readonly otherwise: ExpressionNode;
      readonly at: number;
    }
  | {
      readonly kind: "arrow";
      readonly params: readonly string[];
      readonly body: ExpressionNode;
      readonly at: number;
    }
  | {
      readonly kind: "jsx";
      readonly name: string;
      readonly props: readonly { readonly name: string; readonly value: ExpressionNode }[];
      readonly children: readonly ExpressionNode[];
      readonly at: number;
    };

const BINARY_LEVELS: readonly (readonly string[])[] = [
  ["||"],
  ["&&"],
  ["===", "!=="],
  ["<=", ">=", "<", ">"],
  ["+", "-"],
  ["*", "/", "%"],
];

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*/u;
const JSX_NAME = /^[A-Za-z][A-Za-z0-9_$]*(?:\.[A-Za-z][A-Za-z0-9_$]*)*/u;

/** The expression parser: a recursive descent over one brace expression. */
class ExpressionParser {
  private readonly text: string;
  private readonly start: TextLocation;
  private pos = 0;

  constructor(text: string, start: TextLocation) {
    this.text = text;
    this.start = start;
  }

  fail(reason: string, at = this.pos): never {
    const where = locate(this.text, at, this.start);
    throw new MdxError(reason, where.line, where.column);
  }

  parse(): ExpressionNode {
    this.skipSpace();
    if (this.pos >= this.text.length) {
      this.fail("the expression is empty");
    }
    const node = this.parseExpression();
    this.skipSpace();
    if (this.pos < this.text.length) {
      this.fail("unexpected " + describeValue(this.text[this.pos] ?? "") + " after the expression");
    }
    return node;
  }

  private skipSpace(): void {
    while (this.pos < this.text.length && /[ \t\n\r]/u.test(this.text[this.pos] ?? "")) {
      this.pos += 1;
    }
  }

  private peek(distance = 0): string {
    return this.text[this.pos + distance] ?? "";
  }

  private parseExpression(): ExpressionNode {
    return this.parseConditional();
  }

  private parseConditional(): ExpressionNode {
    const at = this.pos;
    const test = this.parseBinary(0);
    this.skipSpace();
    if (this.text.startsWith("?.", this.pos)) {
      this.fail("optional chaining is not supported; read the property directly");
    }
    if (this.peek() !== "?") {
      return test;
    }
    this.pos += 1;
    const then = this.parseExpression();
    this.skipSpace();
    if (this.peek() !== ":") {
      this.fail("a conditional expression needs : after its consequence");
    }
    this.pos += 1;
    const otherwise = this.parseExpression();
    return { kind: "conditional", test, then, otherwise, at };
  }

  private parseBinary(level: number): ExpressionNode {
    const operators = BINARY_LEVELS[level];
    if (operators === undefined) {
      return this.parseUnary();
    }
    let left = this.parseBinary(level + 1);
    for (;;) {
      this.skipSpace();
      const op = this.matchOperator(operators);
      if (op === undefined) {
        return left;
      }
      const at = this.pos;
      this.pos += op.length;
      const right = this.parseBinary(level + 1);
      left = { kind: "binary", op, left, right, at };
    }
  }

  private matchOperator(operators: readonly string[]): string | undefined {
    for (const op of operators) {
      if (!this.text.startsWith(op, this.pos)) {
        continue;
      }
      const next = this.text[this.pos + op.length] ?? "";
      if ((op === "<" || op === ">") && next === "=") {
        continue;
      }
      return op;
    }
    return undefined;
  }

  private parseUnary(): ExpressionNode {
    this.skipSpace();
    const at = this.pos;
    const char = this.peek();
    if (char === "!" || char === "-") {
      this.pos += 1;
      const arg = this.parseUnary();
      return { kind: "unary", op: char, arg, at };
    }
    if (char === "+") {
      this.fail("unary + is not supported");
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ExpressionNode {
    let node = this.parsePrimary();
    for (;;) {
      const save = this.pos;
      this.skipSpace();
      const char = this.peek();
      if (char === ".") {
        this.pos += 1;
        const propertyAt = this.pos;
        this.skipSpace();
        const name = this.readWord();
        if (name === "") {
          this.fail("expected a property name after .");
        }
        node = { kind: "member", object: node, property: name, at: propertyAt };
        continue;
      }
      if (char === "[") {
        const at = this.pos;
        this.pos += 1;
        const property = this.parseExpression();
        this.skipSpace();
        if (this.peek() !== "]") {
          this.fail("expected ] to close an index expression");
        }
        this.pos += 1;
        node = { kind: "index", object: node, property, at };
        continue;
      }
      if (char === "(") {
        const at = this.pos;
        const args = this.readArguments();
        node = { kind: "call", callee: node, args, at };
        continue;
      }
      this.pos = save;
      return node;
    }
  }

  private readArguments(): readonly ExpressionNode[] {
    if (this.peek() !== "(") {
      this.fail("expected (");
    }
    this.pos += 1;
    const args: ExpressionNode[] = [];
    for (;;) {
      this.skipSpace();
      if (this.peek() === ")") {
        this.pos += 1;
        return args;
      }
      if (this.pos >= this.text.length) {
        this.fail("the argument list is not closed");
      }
      if (this.text.startsWith("...", this.pos)) {
        this.fail("spread arguments are not supported");
      }
      args.push(this.parseExpression());
      this.skipSpace();
      const separator = this.peek();
      if (separator === ",") {
        this.pos += 1;
        continue;
      }
      if (separator === ")") {
        this.pos += 1;
        return args;
      }
      this.fail("expected , or ) in an argument list");
    }
  }

  private readWord(): string {
    const match = IDENTIFIER.exec(this.text.slice(this.pos));
    if (match === null) {
      return "";
    }
    this.pos += match[0].length;
    return match[0];
  }

  private parsePrimary(): ExpressionNode {
    this.skipSpace();
    const at = this.pos;
    if (this.pos >= this.text.length) {
      this.fail("an expression was expected");
    }
    const char = this.peek();

    if (char === '"' || char === "'") {
      return { kind: "literal", value: this.readString(char), at };
    }
    if (char === "\u0060") {
      return this.readTemplate(at);
    }
    if (/[0-9]/u.test(char)) {
      const match = /^[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/u.exec(this.text.slice(this.pos));
      if (match === null) {
        this.fail("malformed number");
      }
      this.pos += match[0].length;
      return { kind: "literal", value: Number(match[0]), at };
    }
    if (char === "[") {
      return this.readArray(at);
    }
    if (char === "{") {
      return this.readObject(at);
    }
    if (char === "(") {
      return this.readParen(at);
    }
    if (char === "<") {
      return this.readJsx(at);
    }
    if (char === "/") {
      this.fail("a regular expression is not supported; calls and literals are the expression language");
    }
    const word = this.readWord();
    if (word === "") {
      this.fail("unsupported expression starting with " + describeValue(char));
    }
    if (word === "true" || word === "false") {
      return { kind: "literal", value: word === "true", at };
    }
    if (word === "null") {
      return { kind: "literal", value: null, at };
    }
    if (word === "undefined") {
      return { kind: "literal", value: undefined, at };
    }
    if (
      word === "new" ||
      word === "typeof" ||
      word === "instanceof" ||
      word === "this" ||
      word === "delete" ||
      word === "void"
    ) {
      this.fail(
        "the " + JSON.stringify(word) + " operator is not supported; the expression language is literals, scope values, calls and JSX",
      );
    }
    if (word === "async" || word === "await") {
      this.fail("async expressions are not supported");
    }
    if (word === "function") {
      this.fail("function declarations are not supported; use an arrow function");
    }
    const save = this.pos;
    this.skipSpace();
    if (this.text.startsWith("=>", this.pos)) {
      this.pos += 2;
      const body = this.parseExpression();
      return { kind: "arrow", params: [word], body, at };
    }
    this.pos = save;
    return { kind: "identifier", name: word, at };
  }

  private readString(quote: string): string {
    const start = this.pos;
    this.pos += 1;
    let value = "";
    while (this.pos < this.text.length) {
      const char = this.peek();
      if (char === quote) {
        this.pos += 1;
        return value;
      }
      if (char === "\\") {
        const escaped = this.peek(1);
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
          this.fail("unsupported escape backslash-" + escaped + " in a string");
        }
        value += map[escaped] ?? "";
        this.pos += 2;
        continue;
      }
      value += char;
      this.pos += 1;
    }
    return this.fail("the string is not closed", start);
  }

  private readTemplate(at: number): ExpressionNode {
    this.pos += 1;
    const parts: string[] = [];
    const expressions: ExpressionNode[] = [];
    let buffer = "";
    while (this.pos < this.text.length) {
      const char = this.peek();
      if (char === "\u0060") {
        this.pos += 1;
        parts.push(buffer);
        return { kind: "template", parts, expressions, at };
      }
      if (char === "\\") {
        const escaped = this.peek(1);
        buffer += escaped === "n" ? "\n" : escaped === "t" ? "\t" : escaped;
        this.pos += 2;
        continue;
      }
      if (char === "$" && this.peek(1) === "{") {
        this.pos += 2;
        parts.push(buffer);
        buffer = "";
        expressions.push(this.parseExpression());
        this.skipSpace();
        if (this.peek() !== "}") {
          this.fail("expected } to close a template substitution");
        }
        this.pos += 1;
        continue;
      }
      buffer += char;
      this.pos += 1;
    }
    return this.fail("the template string is not closed", at);
  }

  private readArray(at: number): ExpressionNode {
    this.pos += 1;
    const items: ExpressionNode[] = [];
    for (;;) {
      this.skipSpace();
      if (this.peek() === "]") {
        this.pos += 1;
        return { kind: "array", items, at };
      }
      if (this.pos >= this.text.length) {
        this.fail("the array is not closed");
      }
      if (this.text.startsWith("...", this.pos)) {
        this.fail("spread elements are not supported");
      }
      items.push(this.parseExpression());
      this.skipSpace();
      const separator = this.peek();
      if (separator === ",") {
        this.pos += 1;
        continue;
      }
      if (separator === "]") {
        this.pos += 1;
        return { kind: "array", items, at };
      }
      this.fail("expected , or ] in an array");
    }
  }

  private readObject(at: number): ExpressionNode {
    this.pos += 1;
    const entries: { key: string; value: ExpressionNode }[] = [];
    const keys = new Set<string>();
    for (;;) {
      this.skipSpace();
      if (this.peek() === "}") {
        this.pos += 1;
        return { kind: "object", entries, at };
      }
      if (this.pos >= this.text.length) {
        this.fail("the object is not closed");
      }
      if (this.text.startsWith("...", this.pos)) {
        this.fail("spread properties are not supported");
      }
      let key: string;
      const char = this.peek();
      if (char === '"' || char === "'") {
        key = this.readString(char);
      } else {
        const word = this.readWord();
        if (word === "") {
          this.fail("object keys must be strings or identifiers");
        }
        key = word;
      }
      if (keys.has(key)) {
        this.fail("duplicate object key " + JSON.stringify(key));
      }
      keys.add(key);
      this.skipSpace();
      let value: ExpressionNode;
      if (this.peek() === ":") {
        this.pos += 1;
        value = this.parseExpression();
      } else if (this.peek() === "," || this.peek() === "}") {
        value = { kind: "identifier", name: key, at: this.pos - key.length };
      } else {
        this.fail("expected : after an object key");
      }
      entries.push({ key, value });
      this.skipSpace();
      const separator = this.peek();
      if (separator === ",") {
        this.pos += 1;
        continue;
      }
      if (separator === "}") {
        this.pos += 1;
        return { kind: "object", entries, at };
      }
      this.fail("expected , or } in an object");
    }
  }

  private readParen(at: number): ExpressionNode {
    if (this.arrowAhead()) {
      this.pos += 1;
      const params: string[] = [];
      for (;;) {
        this.skipSpace();
        if (this.peek() === ")") {
          this.pos += 1;
          break;
        }
        const name = this.readWord();
        if (name === "") {
          this.fail("arrow function parameters must be names");
        }
        params.push(name);
        this.skipSpace();
        if (this.peek() === ",") {
          this.pos += 1;
        }
      }
      this.skipSpace();
      if (!this.text.startsWith("=>", this.pos)) {
        this.fail("expected => after arrow function parameters");
      }
      this.pos += 2;
      this.skipSpace();
      if (this.peek() === "{") {
        this.fail("an arrow function body must be an expression, not a block");
      }
      const body = this.parseExpression();
      return { kind: "arrow", params, body, at };
    }
    this.pos += 1;
    const inner = this.parseExpression();
    this.skipSpace();
    if (this.peek() !== ")") {
      this.fail("expected ) to close a parenthesised expression");
    }
    this.pos += 1;
    return inner;
  }

  /** Whether the "(" at the cursor opens an arrow function's parameter list. */
  private arrowAhead(): boolean {
    const save = this.pos;
    try {
      this.pos += 1;
      for (;;) {
        this.skipSpace();
        if (this.peek() === ")") {
          this.pos += 1;
          this.skipSpace();
          return this.text.startsWith("=>", this.pos);
        }
        if (this.readWord() === "") {
          return false;
        }
        this.skipSpace();
        if (this.peek() === ",") {
          this.pos += 1;
          continue;
        }
        if (this.peek() !== ")") {
          return false;
        }
      }
    } finally {
      this.pos = save;
    }
  }

  // -- JSX inside an expression ---------------------------------------------

  private readJsx(at: number): ExpressionNode {
    this.pos += 1;
    if (this.peek() === ">") {
      this.fail("JSX fragments are not supported; wrap the children in an element");
    }
    const match = JSX_NAME.exec(this.text.slice(this.pos));
    if (match === null) {
      this.fail("expected a tag name after < in a JSX element");
    }
    const name = match[0];
    this.pos += name.length;
    const props: { name: string; value: ExpressionNode }[] = [];
    const seen = new Set<string>();
    for (;;) {
      this.skipSpace();
      if (this.pos >= this.text.length) {
        this.fail("the JSX element <" + name + "> is not closed");
      }
      if (this.text.startsWith("/>", this.pos)) {
        this.pos += 2;
        return { kind: "jsx", name, props, children: [], at };
      }
      if (this.peek() === ">") {
        this.pos += 1;
        break;
      }
      if (this.peek() === "{") {
        this.fail("spread props are not supported");
      }
      const propMatch = IDENTIFIER.exec(this.text.slice(this.pos));
      if (propMatch === null) {
        this.fail("expected a prop name or > in the JSX element <" + name + ">");
      }
      const propName = propMatch[0];
      this.pos += propName.length;
      if (seen.has(propName)) {
        this.fail("duplicate prop " + JSON.stringify(propName));
      }
      seen.add(propName);
      const propAt = this.pos - propName.length;
      this.skipSpace();
      if (this.peek() !== "=") {
        props.push({ name: propName, value: { kind: "literal", value: true, at: propAt } });
        continue;
      }
      this.pos += 1;
      this.skipSpace();
      const char = this.peek();
      if (char === '"' || char === "'") {
        const value = this.readString(char);
        props.push({ name: propName, value: { kind: "literal", value, at: propAt } });
        continue;
      }
      if (char === "{") {
        this.pos += 1;
        const value = this.parseExpression();
        this.skipSpace();
        if (this.peek() !== "}") {
          this.fail("expected } to close a JSX prop value");
        }
        this.pos += 1;
        props.push({ name: propName, value });
        continue;
      }
      this.fail("a JSX prop value is a quoted string or a brace expression");
    }

    const children: ExpressionNode[] = [];
    let buffer = "";
    const flush = (): void => {
      const text = buffer.replace(/\s+/gu, " ").trim();
      buffer = "";
      if (text !== "") {
        children.push({ kind: "literal", value: text, at });
      }
    };
    while (this.pos < this.text.length) {
      if (this.text.startsWith("</", this.pos)) {
        flush();
        this.pos += 2;
        this.skipSpace();
        const closeMatch = JSX_NAME.exec(this.text.slice(this.pos));
        if (closeMatch === null) {
          this.fail("expected a tag name after </");
        }
        this.pos += closeMatch[0].length;
        this.skipSpace();
        if (this.peek() !== ">") {
          this.fail("expected > after </" + closeMatch[0]);
        }
        this.pos += 1;
        if (closeMatch[0] !== name) {
          this.fail("</" + closeMatch[0] + "> closes <" + name + ">", at);
        }
        return { kind: "jsx", name, props, children, at };
      }
      const char = this.peek();
      if (char === "<") {
        flush();
        children.push(this.readJsx(this.pos));
        continue;
      }
      if (char === "{") {
        const commentAt = this.pos;
        this.pos += 1;
        this.skipSpace();
        if (this.text.startsWith("/*", this.pos)) {
          const end = this.text.indexOf("*/", this.pos + 2);
          if (end === -1) {
            this.fail("the comment is not closed", commentAt);
          }
          this.pos = end + 2;
          this.skipSpace();
          if (this.peek() !== "}") {
            this.fail("expected } after a comment");
          }
          this.pos += 1;
          continue;
        }
        flush();
        const expression = this.parseExpression();
        this.skipSpace();
        if (this.peek() !== "}") {
          this.fail("expected } to close a JSX child expression");
        }
        this.pos += 1;
        children.push(expression);
        continue;
      }
      buffer += char;
      this.pos += 1;
    }
    return this.fail("the JSX element <" + name + "> is not closed", at);
  }
}

/** Parse one brace expression's text, without evaluating it. */
export function parseExpression(text: string, location: TextLocation): ExpressionNode {
  return new ExpressionParser(text, location).parse();
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/** The environment chain an expression is evaluated against. */
function envFrom(values: Readonly<Record<string, unknown>>): Env {
  const env: Env = Object.create(null) as Env;
  return Object.assign(env, values);
}

function evaluateNode(node: ExpressionNode, env: Env, text: string, start: TextLocation): unknown {
  const failAt = (at: number, reason: string): never => {
    const found = locate(text, at, start);
    throw new MdxError(reason, found.line, found.column);
  };
  switch (node.kind) {
    case "literal":
      return node.value;
    case "identifier": {
      if (node.name in env) {
        return env[node.name];
      }
      return failAt(
        node.at,
        "unknown identifier " +
          JSON.stringify(node.name) +
          "; an expression may name the scope, the module scope or a literal",
      );
    }
    case "member": {
      const target = evaluateNode(node.object, env, text, start);
      if (FORBIDDEN.has(node.property)) {
        return failAt(node.at, "reading " + JSON.stringify(node.property) + " is not allowed in an expression");
      }
      if (target === null || target === undefined) {
        return failAt(
          node.at,
          "cannot read " + JSON.stringify(node.property) + " of " + describeValue(target),
        );
      }
      return (target as Record<string, unknown>)[node.property];
    }
    case "index": {
      const target = evaluateNode(node.object, env, text, start);
      const key = evaluateNode(node.property, env, text, start);
      if (typeof key !== "string" && typeof key !== "number") {
        return failAt(node.at, "an index must be a string or a number");
      }
      const name = String(key);
      if (FORBIDDEN.has(name)) {
        return failAt(node.at, "reading " + JSON.stringify(name) + " is not allowed in an expression");
      }
      if (target === null || target === undefined) {
        return failAt(node.at, "cannot read " + JSON.stringify(name) + " of " + describeValue(target));
      }
      return (target as Record<string, unknown>)[name];
    }
    case "call": {
      const callee = evaluateNode(node.callee, env, text, start);
      if (typeof callee !== "function") {
        return failAt(node.at, "this value is not callable: " + describeValue(callee));
      }
      // A method read from a value is called on that value: Array.prototype.map
      // needs its array. Anything else is called without a receiver.
      const receiver =
        node.callee.kind === "member" ? evaluateNode(node.callee.object, env, text, start) : undefined;
      const args = node.args.map((arg) => evaluateNode(arg, env, text, start));
      try {
        return receiver === undefined
          ? (callee as (...rest: unknown[]) => unknown)(...args)
          : (callee as (...rest: unknown[]) => unknown).apply(receiver, args);
      } catch (error) {
        if (error instanceof MdxError) {
          throw error;
        }
        return failAt(
          node.at,
          "this call threw: " + (error instanceof Error ? error.message : String(error)),
        );
      }
    }
    case "array":
      return node.items.map((item) => evaluateNode(item, env, text, start));
    case "object": {
      const value: Record<string, unknown> = {};
      for (const entry of node.entries) {
        value[entry.key] = evaluateNode(entry.value, env, text, start);
      }
      return value;
    }
    case "template": {
      let out = node.parts[0] ?? "";
      node.expressions.forEach((expression, at) => {
        out += String(evaluateNode(expression, env, text, start)) + (node.parts[at + 1] ?? "");
      });
      return out;
    }
    case "unary": {
      const value = evaluateNode(node.arg, env, text, start);
      if (node.op === "!") {
        return !value;
      }
      if (typeof value !== "number") {
        return failAt(node.at, "unary - needs a number, got " + describeValue(value));
      }
      return -value;
    }
    case "binary": {
      const left = evaluateNode(node.left, env, text, start);
      if (node.op === "&&") {
        return left ? evaluateNode(node.right, env, text, start) : left;
      }
      if (node.op === "||") {
        return left ? left : evaluateNode(node.right, env, text, start);
      }
      const right = evaluateNode(node.right, env, text, start);
      switch (node.op) {
        case "===":
          return left === right;
        case "!==":
          return left !== right;
        case "<":
          return (left as number) < (right as number);
        case "<=":
          return (left as number) <= (right as number);
        case ">":
          return (left as number) > (right as number);
        case ">=":
          return (left as number) >= (right as number);
        case "+":
          return (left as number) + (right as number);
        case "-":
          return (left as number) - (right as number);
        case "*":
          return (left as number) * (right as number);
        case "/":
          return (left as number) / (right as number);
        case "%":
          return (left as number) % (right as number);
        default:
          return failAt(node.at, "unsupported operator " + JSON.stringify(node.op));
      }
    }
    case "conditional":
      return evaluateNode(node.test, env, text, start)
        ? evaluateNode(node.then, env, text, start)
        : evaluateNode(node.otherwise, env, text, start);
    case "arrow": {
      const params = node.params;
      const body = node.body;
      return (...args: readonly unknown[]): unknown => {
        const inner: Env = Object.create(env) as Env;
        params.forEach((param, at) => {
          inner[param] = args[at];
        });
        return evaluateNode(body, inner, text, start);
      };
    }
    case "jsx": {
      const props: Record<string, unknown> = {};
      for (const prop of node.props) {
        props[prop.name] = evaluateNode(prop.value, env, text, start);
      }
      const children = node.children.map(
        (child) => evaluateNode(child, env, text, start) as ReactNode,
      );
      const type = resolveTag(node.name, env, node.at, text, start);
      return createElement(type, props, ...children);
    }
    default:
      return failAt(0, "unsupported expression");
  }
}

/** The element type a JSX tag names: a scope component, or an intrinsic element. */
function resolveTag(
  name: string,
  env: Env,
  at: number,
  text: string,
  start: TextLocation,
): string | ComponentType<Record<string, unknown>> {
  if (name.includes(".")) {
    const segments = name.split(".");
    const head = segments[0];
    let value: unknown = head !== undefined && head in env ? env[head] : undefined;
    for (const segment of segments.slice(1)) {
      if (value === null || value === undefined) {
        break;
      }
      value = (value as Record<string, unknown>)[segment];
    }
    if (typeof value === "function") {
      return value as ComponentType<Record<string, unknown>>;
    }
    const found = locate(text, at, start);
    throw new MdxError("unknown component <" + name + ">", found.line, found.column);
  }
  if (/^[A-Z]/u.test(name)) {
    if (name in env && typeof env[name] === "function") {
      return env[name] as ComponentType<Record<string, unknown>>;
    }
    const found = locate(text, at, start);
    throw new MdxError(
      "unknown component <" + name + "> in a JSX expression",
      found.line,
      found.column,
    );
  }
  // A lower-case tag in an expression is JSX the author wrote, not raw HTML in
  // markdown: React creates the element and escapes its text. Markdown text
  // itself stays restricted to INLINE_ELEMENTS; this is the other door.
  if (!/^[a-z][a-z0-9-]*$/u.test(name)) {
    const found = locate(text, at, start);
    throw new MdxError("unknown JSX element <" + name + ">", found.line, found.column);
  }
  return name;
}

/**
 * Parse and evaluate one brace expression against a scope. This is the only way
 * content code runs: the environment is exactly the values the caller passes,
 * and there is no path from it to a global object.
 */
export function evaluateExpression(
  text: string,
  location: TextLocation,
  scope: Readonly<Record<string, unknown>>,
): unknown {
  const node = parseExpression(text, location);
  return evaluateNode(node, envFrom(scope), text, location);
}

// ---------------------------------------------------------------------------
// Module statements: import and export
// ---------------------------------------------------------------------------

/** One binding an import pulls out of a module namespace. */
export interface MdxImportBinding {
  /** The name in the exported module. */
  readonly imported: string;
  /** The name the document uses. */
  readonly local: string;
}

/** One import statement, as data. */
export interface MdxImport {
  /** The specifier exactly as written, relative to the .mdx file. */
  readonly specifier: string;
  /** The namespace binding (import * as ns), when the statement makes one. */
  readonly namespace?: string;
  /** The default binding (import X from), when the statement makes one. */
  readonly defaultName?: string;
  /** The named bindings (import { a, b as c }). */
  readonly named: readonly MdxImportBinding[];
  /** 1-based line of the statement. */
  readonly line: number;
  /** 1-based column of the statement. */
  readonly column: number;
}

/** One export const statement, as data. */
export interface MdxExport {
  readonly name: string;
  /** The expression text after the =, already trimmed. */
  readonly expression: string;
  /** Where the expression starts, so an evaluation error points at it. */
  readonly line: number;
  readonly column: number;
}

/** One module-level statement, in the order it appears. */
export type MdxModuleStatement =
  | { readonly kind: "import"; readonly statement: MdxImport }
  | { readonly kind: "export"; readonly statement: MdxExport };

type ImportResult =
  | { readonly ok: true; readonly value: MdxImport }
  | { readonly ok: false; readonly reason: string; readonly column: number };

const IMPORT_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/u;

/** Parse one single-line import statement. */
function parseImportStatement(text: string, line: number, column: number): ImportResult {
  const trimmed = text.trim();
  const start = column + (text.length - text.trimStart().length);
  const rest = trimmed.slice("import".length);
  if (!/^[ \t]/u.test(rest)) {
    return { ok: false, reason: "expected a space after import", column: start + "import".length };
  }
  const body = rest.trim();
  if (body.startsWith("type ")) {
    return { ok: false, reason: "type-only imports are not supported", column: start };
  }
  if (body.startsWith('"') || body.startsWith("'")) {
    return { ok: false, reason: "side-effect imports are not supported; bind a name", column: start };
  }
  const fromAt = body.lastIndexOf(" from ");
  if (fromAt === -1) {
    return {
      ok: false,
      reason: 'expected from "<relative path>" in an import statement',
      column: start,
    };
  }
  const clause = body.slice(0, fromAt).trim();
  const source = body.slice(fromAt + " from ".length).trim();
  const specifierMatch = /^(["'])([^"']+)\1;?$/u.exec(source);
  if (specifierMatch === null) {
    return {
      ok: false,
      reason: "expected one quoted specifier after from in an import statement",
      column: start,
    };
  }
  const specifier = specifierMatch[2] ?? "";
  if (!specifier.startsWith(".")) {
    return {
      ok: false,
      reason:
        "only relative imports are supported (got " +
        JSON.stringify(specifier) +
        "); the compiler will not resolve packages",
      column: start + body.indexOf(source, fromAt),
    };
  }

  let namespace: string | undefined;
  let defaultName: string | undefined;
  const named: MdxImportBinding[] = [];
  const openBrace = clause.indexOf("{");
  if (clause.startsWith("* as ")) {
    const name = clause.slice("* as ".length).trim();
    if (!IMPORT_IDENTIFIER.test(name)) {
      return { ok: false, reason: "expected one namespace binding: * as name", column: start };
    }
    namespace = name;
  } else if (openBrace !== -1) {
    const closeBrace = clause.indexOf("}", openBrace);
    if (closeBrace === -1) {
      return {
        ok: false,
        reason: "an import must fit on one line: close the named bindings with }",
        column: start,
      };
    }
    if (clause.slice(closeBrace + 1).trim() !== "") {
      return { ok: false, reason: "unexpected text after the named import list", column: start };
    }
    const head = clause.slice(0, openBrace).trim();
    if (head !== "") {
      const withoutComma = head.endsWith(",") ? head.slice(0, -1).trim() : head;
      if (!IMPORT_IDENTIFIER.test(withoutComma)) {
        return {
          ok: false,
          reason: "expected a default import name before the named list",
          column: start,
        };
      }
      defaultName = withoutComma;
    }
    const inner = clause.slice(openBrace + 1, closeBrace).trim();
    for (const binding of inner.split(",").map((entry) => entry.trim())) {
      if (binding === "") {
        continue;
      }
      const match =
        /^([A-Za-z_$][A-Za-z0-9_$]*)(?:[ \t]+as[ \t]+([A-Za-z_$][A-Za-z0-9_$]*))?$/u.exec(binding);
      if (match === null) {
        return {
          ok: false,
          reason: "expected a name or name as local in a named import list",
          column: start,
        };
      }
      const imported = match[1] ?? "";
      named.push({ imported, local: match[2] ?? imported });
    }
  } else {
    const withoutComma = clause.endsWith(",") ? clause.slice(0, -1).trim() : clause.trim();
    if (!IMPORT_IDENTIFIER.test(withoutComma)) {
      return { ok: false, reason: "expected a default import name or a named list", column: start };
    }
    defaultName = withoutComma;
  }

  if (namespace === undefined && defaultName === undefined && named.length === 0) {
    return { ok: false, reason: "the import statement binds no name", column: start };
  }

  const statement: MdxImport = {
    specifier,
    named,
    line,
    column: start,
    ...(namespace === undefined ? {} : { namespace }),
    ...(defaultName === undefined ? {} : { defaultName }),
  };
  return { ok: true, value: statement };
}

type ExportResult =
  | { readonly ok: true; readonly value: MdxExport }
  | { readonly ok: false; readonly reason: string; readonly column: number };

/** Parse one single-line export const statement. */
function parseExportStatement(text: string, line: number, column: number): ExportResult {
  const trimmed = text.trim();
  const start = column + (text.length - text.trimStart().length);
  const rest = trimmed.slice("export".length);
  if (!/^[ \t]/u.test(rest)) {
    return { ok: false, reason: "expected a space after export", column: start + "export".length };
  }
  const body = rest.trim();
  const onlyConst = "only export const name = expression is supported";
  if (body.startsWith("default")) {
    return {
      ok: false,
      reason: "export default is not supported; export a named value with export const",
      column: start,
    };
  }
  if (!body.startsWith("const ")) {
    return { ok: false, reason: onlyConst, column: start };
  }
  const declaration = body.slice("const ".length);
  const equalsAt = declaration.indexOf("=");
  if (equalsAt === -1) {
    return { ok: false, reason: onlyConst, column: start };
  }
  const name = declaration.slice(0, equalsAt).trim();
  if (!IMPORT_IDENTIFIER.test(name)) {
    return { ok: false, reason: onlyConst, column: start };
  }
  let expression = declaration.slice(equalsAt + 1).trim();
  if (expression.endsWith(";")) {
    expression = expression.slice(0, -1).trim();
  }
  if (expression === "") {
    return { ok: false, reason: "the export has no value", column: start };
  }
  return {
    ok: true,
    value: {
      name,
      expression,
      line,
      column: column + text.indexOf(expression),
    },
  };
}

/**
 * The module statements at the top of a document body: import lines and
 * export const lines, in order, up to the first line that is neither. Module
 * statements after content are an error the block parser reports, because MDX
 * (like ESM) puts them before the body.
 */
export function scanModuleStatements(lines: readonly SourceLine[]): {
  readonly statements: readonly MdxModuleStatement[];
  readonly bodyStart: number;
} {
  const statements: MdxModuleStatement[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line === undefined) {
      break;
    }
    const text = line.text;
    if (text.trim() === "") {
      index += 1;
      continue;
    }
    const head = text.trimStart();
    if (/^import\b/u.test(head)) {
      const result = parseImportStatement(text, line.line, line.column);
      if (!result.ok) {
        throw new MdxError(result.reason, line.line, result.column);
      }
      statements.push({ kind: "import", statement: result.value });
      index += 1;
      continue;
    }
    if (/^export\b/u.test(head)) {
      const result = parseExportStatement(text, line.line, line.column);
      if (!result.ok) {
        throw new MdxError(result.reason, line.line, result.column);
      }
      statements.push({ kind: "export", statement: result.value });
      index += 1;
      continue;
    }
    break;
  }
  return { statements, bodyStart: index };
}

/**
 * The relative specifiers one .mdx file imports, without compiling it. The Vite
 * plugin and check-mdx.mjs use this to load the modules a document names before
 * compiling it (compilation itself is synchronous).
 */
export function listImportSpecifiers(source: string): string[] {
  const normalized = source.replace(/\r\n?/gu, "\n");
  const lines = normalized.split("\n");
  let start = 0;
  if ((lines[0] ?? "").trim() === "---") {
    for (let index = 1; index < lines.length; index += 1) {
      if ((lines[index] ?? "").trim() === "---") {
        start = index + 1;
        break;
      }
    }
  }
  const body: SourceLine[] = lines
    .slice(start)
    .map((text, at) => ({ text, line: start + at + 1, column: 1 }));
  const specifiers: string[] = [];
  try {
    for (const statement of scanModuleStatements(body).statements) {
      if (statement.kind === "import" && !specifiers.includes(statement.statement.specifier)) {
        specifiers.push(statement.statement.specifier);
      }
    }
  } catch {
    // A malformed statement is the compiler's error to report, with its
    // location; this scan only finds what has to be loaded before compiling.
  }
  return specifiers;
}

// ---------------------------------------------------------------------------
// Module emission: one .mdx as an ES module
// ---------------------------------------------------------------------------

export interface MdxModuleOptions {
  /** The .mdx file's path, for the generated header comment. */
  readonly file: string;
  /** Import specifier for the compiler module (lib/mdx.ts), relative to the .mdx. */
  readonly runtime: string;
}

/**
 * The source of the ES module a .mdx file compiles to.
 *
 * The document's own relative imports stay exactly as written and become real
 * imports here, so the module graph - not a path-guessing loader - resolves
 * them. The compiler is synchronous, so the imported namespaces are loaded
 * first and passed in as a map keyed by the specifier; the compile runs once,
 * when the module is evaluated. The exported names are the runtime shape the
 * app already knows: frontmatter, blocks, headings.
 */
export function emitMdxModule(source: string, options: MdxModuleOptions): string {
  const specifiers = listImportSpecifiers(source);
  const imports = specifiers.map(
    (specifier, at) => "import * as __mdxModule" + at + " from " + JSON.stringify(specifier) + ";",
  );
  const entries = specifiers.map(
    (specifier, at) => JSON.stringify(specifier) + ": __mdxModule" + at,
  );
  const modules = entries.length === 0 ? "undefined" : "{ " + entries.join(", ") + " }";
  return [
    "// Generated from " + options.file + " by @ui-kit/docs lib/mdx-runtime.ts.",
    "// Edit the .mdx file, not this module.",
    "import { compileMdx, docsScope } from " + JSON.stringify(options.runtime) + ";",
    ...imports,
    "const __source = " + JSON.stringify(source) + ";",
    "const __compiled = compileMdx(__source, docsScope, { modules: " + modules + " });",
    "export default __compiled;",
    "export const frontmatter = __compiled.frontmatter;",
    "export const blocks = __compiled.blocks;",
    "export const headings = __compiled.headings;",
  ].join("\n");
}

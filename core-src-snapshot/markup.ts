// A description as HTML text, with no document.
//
// This is the other half of `render.ts`: the same description tree, serialised
// instead of built. It exists so a host can server-render the kit's own markup —
// `describe(definition, props)` produces the description without touching the
// DOM, and this turns it into a string. Nothing here decides anything; the two
// renderers disagree only in what they can express (see the notes below).
//
// What is deliberately not serialised:
//
// - **Listeners and refs.** There is nothing to attach them to on the server, and
//   the adapter wires them when the component takes over on the client.
// - **`portal`.** A portalled element is part of the component's semantics, so it
//   is rendered in the natural position in the markup. The client moves it to the
//   layer root once the component mounts, which is a DOM decision the server
//   cannot make.
//
// @stable — follows semver.

import type { AttrValue, Child, Description } from "./description";

/** Elements that are written without a closing tag. */
const VOID_ELEMENTS = new Set([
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

/** Text never becomes markup: `&`, `<` and `>` are the whole contract. */
function escapeText(value: string): string {
  return value.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}

/** Attribute values are quoted with `"`, so `&`, `<`, `>` and `"` have to go. */
function escapeAttribute(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;");
}

function attributeMarkup(attrs: Record<string, AttrValue> | undefined): string {
  if (!attrs) {
    return "";
  }
  let out = "";
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    // `true` is an empty attribute in HTML, exactly as the DOM renderer writes it.
    const text = value === true ? "" : String(value);
    out += text === "" ? ` ${name}` : ` ${name}="${escapeAttribute(text)}"`;
  }
  return out;
}

function childMarkup(child: Child): string {
  if (child === null || child === undefined || child === false) {
    return "";
  }
  if (typeof child === "string") {
    return escapeText(child);
  }
  if (typeof child === "number") {
    return escapeText(String(child));
  }
  return toMarkup(child);
}

/**
 * Serialises a description tree.
 *
 * The output is what a browser would build from the same description: the same
 * attributes (absent for `false`/`null`/`undefined`, empty for `true`), the same
 * text, the same nesting. A `<script>` or `<style>` child is possible in
 * principle because a description names a tag; no component produces one, and
 * text is escaped either way.
 */
export function toMarkup(description: Description): string {
  const tag = description.tag;
  const attributes = attributeMarkup(description.attrs);
  const lower = tag.toLowerCase();
  if (VOID_ELEMENTS.has(lower)) {
    return `<${tag}${attributes}>`;
  }
  const children = description.children ?? [];
  let inner = "";
  for (const child of children) {
    inner += childMarkup(child);
  }
  return `<${tag}${attributes}>${inner}</${tag}>`;
}

/** Several descriptions, concatenated. */
export function childrenToMarkup(children: readonly Child[] | undefined): string {
  let out = "";
  for (const child of children ?? []) {
    out += childMarkup(child);
  }
  return out;
}

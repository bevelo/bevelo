// The accessible name computation, as a function of a described element rather
// than of a live one. This is the computation (https://www.w3.org/TR/accname-1.2/#computation-steps) with the
// sources a component actually uses, so the agent, the testing toolkit and a
// component's own warning can agree on the answer.
//
// The element is data: a tag, the attributes that matter, its role and its children,
// with text children as strings. The adapter that reads a real Element stays in
// a11y.ts; keeping the computation here is what lets the awkward cases — an icon
// whose alt is empty, a label that names a field and must not repeat its
// placeholder, two labelledby targets that must be joined with a space — be tested
// without a document.
//
// Internal module: not a public subpath.

/**
 * An element as the name computation sees it: no DOM, no layout, no document.
 *
 * Attributes are the handful the computation reads; a host describing an element
 * from another tree (a server render, a stored tree) supplies them directly. `role`
 * is resolved by the caller, because implicit role mapping is a different question
 * from naming and the adapter already answers it.
 */
export interface DescribedElement {
  /** Lower-case tag name, like "button" or "img". */
  readonly tag: string;
  /** The element's role: its explicit `role`, else the role its tag implies. */
  readonly role?: string | undefined;
  /** The attributes the computation reads, by name. An absent attribute must be
   * absent, not empty: `alt=""` names an image "nothing", and no alt at all lets a
   * title name it. */
  readonly attributes?: Readonly<Record<string, string>> | undefined;
  /** The element's children in document order; a string is a text node. */
  readonly children?: readonly (DescribedElement | string)[] | undefined;
  /** The text of the `<label>` that names this control, when one does. */
  readonly label?: string | undefined;
  /** True when layout puts the element on its own line or in its own box (a
   * block, a flex or grid item) whatever its tag, so its text is spaced from
   * its neighbours'. Left out where there is no layout to ask. */
  readonly block?: boolean | undefined;
}

/**
 * Where an `aria-labelledby` id is resolved.
 *
 * A lookup rather than a map so an adapter can describe a target only when a
 * labelledby actually points at it: walking a whole document to describe every
 * element with an id would make one name cost the page.
 */
export interface NameScope {
  /** The described element with this id, or undefined. */
  get(id: string): DescribedElement | undefined;
}

/** Roles whose name can come from their contents, from ARIA's name-from table. The
 * rest take a name from an attribute, a label, an image's alt or a title only. */
const NAME_FROM_CONTENTS: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "button",
  "cell",
  "checkbox",
  "columnheader",
  "gridcell",
  "heading",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "row",
  "rowheader",
  "switch",
  "tab",
  "treeitem",
]);

/**
 * Tags whose content starts a new line, so their text is joined to what surrounds
 * it with a space.
 *
 * Layout is not available here, and the alternative — asking the adapter for
 * `display` — would make the pure answer depend on whether the element was ever
 * painted. The tag list is the block-level set a component uses inside a named
 * element; the failure mode of a missing tag is two words glued together, not a
 * wrong name, and the failure mode of an extra tag is a space the reader never
 * sees.
 */
const BLOCK_TAGS: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "address", "article", "aside", "blockquote", "br", "dd", "details", "dialog",
  "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1",
  "h2", "h3", "h4", "h5", "h6", "header", "hr", "legend", "li", "main", "nav",
  "ol", "option", "p", "pre", "section", "summary", "table", "tbody", "td",
  "tfoot", "th", "thead", "tr", "ul",
]);

/** Whether a tag's text is separated from its neighbours' by a space. */
export function isBlockTag(tag: string): boolean {
  return BLOCK_TAGS.has(tag.toLowerCase());
}

/** How deep a content walk goes before it gives up. Deeply nested markup cannot
 * produce a name worth reading, and an adversarial tree must not be able to make
 * the computation unbounded. */
const MAX_DEPTH = 8;

interface Walk {
  readonly scope: NameScope | undefined;
  /** Whether this is the text alternative of an `aria-labelledby` target, which
   * uses its contents whatever its role is and does not follow its own labelledby. */
  readonly inLabelledBy: boolean;
  readonly depth: number;
}

/** An attribute's value when it is present, including the empty string. */
function attribute(node: DescribedElement, name: string): string | undefined {
  return node.attributes?.[name];
}

/** An attribute's value when it says something: absent and blank are both "no". */
function textAttribute(node: DescribedElement, name: string): string | undefined {
  const value = attribute(node, name);
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** The resolved role, falling back to the role attribute: a host that describes an
 * element by copying its attributes must not lose the one fact the contents rule
 * depends on. */
function roleOf(node: DescribedElement): string | undefined {
  const role = (node.role ?? attribute(node, "role"))?.trim().toLowerCase();
  return role === undefined || role === "" ? undefined : role;
}

/** Whether the element is out of the accessibility tree by its own markup. Styles
 * are the adapter's to check; a described element has no styles to read. */
function isHidden(node: DescribedElement): boolean {
  return attribute(node, "aria-hidden") === "true" || attribute(node, "hidden") !== undefined;
}

/** Every piece of text inside a described subtree, joined the way the name walk
 * joins it. Used for an SVG's `<title>`, which names the icon without being drawn. */
function textContentOf(node: DescribedElement): string {
  const children = node.children;
  if (children === undefined) {
    return "";
  }
  let text = "";
  for (const child of children) {
    text += typeof child === "string" ? child : textContentOf(child);
  }
  return text;
}

/**
 * An image's, an image button's or an icon's own name: the alt, or an SVG's title.
 * Undefined when the element has none, which is different from an empty alt: an
 * empty alt says "this image is decorative" and stops the computation instead of
 * falling through to a title.
 */
function embeddedName(node: DescribedElement): string | undefined {
  const tag = node.tag.toLowerCase();
  if (tag === "img" || tag === "area") {
    return attribute(node, "alt");
  }
  if (tag === "input" && (attribute(node, "type") ?? "").toLowerCase() === "image") {
    return attribute(node, "alt");
  }
  if (tag !== "svg") {
    return undefined;
  }
  for (const child of node.children ?? []) {
    if (typeof child !== "string" && child.tag.toLowerCase() === "title") {
      return textContentOf(child);
    }
  }
  return undefined;
}

/** A button-shaped input's value, which is its name. Undefined for every other
 * input: a text field's value is data, not a name. */
function inputValueName(node: DescribedElement): string | undefined {
  if (node.tag.toLowerCase() !== "input") {
    return undefined;
  }
  const type = (attribute(node, "type") ?? "text").toLowerCase();
  if (type !== "button" && type !== "submit" && type !== "reset") {
    return undefined;
  }
  return textAttribute(node, "value");
}

/** The names of the elements an `aria-labelledby` points at, in token order,
 * joined with a space. Unresolvable ids are skipped rather than named as ids. */
function labelledByOf(node: DescribedElement, walk: Walk): string {
  const value = attribute(node, "aria-labelledby");
  const scope = walk.scope;
  if (value === undefined || scope === undefined) {
    return "";
  }
  const parts: string[] = [];
  for (const token of value.trim().split(/\s+/u)) {
    if (token === "") {
      continue;
    }
    const target = scope.get(token);
    if (target === undefined) {
      continue;
    }
    const name = nameOf(target, { ...walk, inLabelledBy: true });
    if (name !== "") {
      parts.push(name);
    }
  }
  return parts.join(" ");
}

/** What a child element adds to the name of its parent's content. */
function nameWithin(node: DescribedElement, walk: Walk): string {
  if (walk.depth > MAX_DEPTH || isHidden(node)) {
    return "";
  }
  const tag = node.tag.toLowerCase();
  // A form control inside a label adds nothing: the label is naming that control,
  // and letting the control speak would read its placeholder twice.
  if (tag === "input" || tag === "select" || tag === "textarea") {
    return "";
  }
  const role = roleOf(node);
  if (role === "none" || role === "presentation") {
    return "";
  }
  const next = { ...walk, depth: walk.depth + 1 };
  if (!walk.inLabelledBy) {
    const labelled = labelledByOf(node, next);
    if (labelled !== "") {
      return " " + labelled + " ";
    }
  }
  const label = textAttribute(node, "aria-label");
  if (label !== undefined) {
    return " " + label + " ";
  }
  const embedded = embeddedName(node);
  if (embedded !== undefined) {
    return embedded === "" ? "" : " " + embedded + " ";
  }
  if (tag === "svg") {
    return "";
  }
  const content = contentOf(node, next);
  if (content !== "") {
    return content;
  }
  const title = textAttribute(node, "title");
  return title === undefined ? "" : " " + title + " ";
}

/** The text a element's contents name it with, with block children padded so two
 * words from two blocks are not glued into one. */
function contentOf(node: DescribedElement, walk: Walk): string {
  const children = node.children;
  if (children === undefined) {
    return "";
  }
  let text = "";
  for (const child of children) {
    if (typeof child === "string") {
      text += child;
      continue;
    }
    const piece = nameWithin(child, walk);
    if (piece === "") {
      continue;
    }
    text += child.block === true || BLOCK_TAGS.has(child.tag.toLowerCase()) ? " " + piece + " " : piece;
  }
  return text;
}

/**
 * The name sources in the order the computation takes them: the labelledby targets,
 * aria-label, a native label, an image's alt, a button input's value, its contents
 * when its role allows that, a title, then a placeholder.
 */
function nameOf(node: DescribedElement, walk: Walk): string {
  if (walk.depth > MAX_DEPTH) {
    return "";
  }
  // A hidden root still has a name: a checker asks a collapsed panel for the name it
  // will have when it opens, and a visually-hidden label is the standard way to name
  // a control. Hidden matters to a *descendant* (nameWithin), which is where an
  // element that is not shown must not contribute text to its parent.
  const next = { ...walk, depth: walk.depth + 1 };
  if (!walk.inLabelledBy) {
    const labelled = labelledByOf(node, next);
    if (labelled !== "") {
      return labelled;
    }
  }
  const label = textAttribute(node, "aria-label");
  if (label !== undefined) {
    return label;
  }
  const native = node.label?.trim();
  if (native !== undefined && native !== "") {
    return native;
  }
  const alt = embeddedName(node);
  if (alt !== undefined) {
    return alt;
  }
  const value = inputValueName(node);
  if (value !== undefined) {
    return value;
  }
  const role = roleOf(node);
  if (walk.inLabelledBy || (role !== undefined && NAME_FROM_CONTENTS.has(role))) {
    const content = contentOf(node, next);
    if (content !== "") {
      return content;
    }
  }
  const title = textAttribute(node, "title");
  if (title !== undefined) {
    return title;
  }
  return textAttribute(node, "placeholder") ?? "";
}

/** The name as a screen reader says it: one space between words, none at the ends.
 * The internal spaces the walk inserts are structural, not part of the text. */
function collapse(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

/**
 * The accessible name of a described element.
 *
 * The computation is the browser's, with two deliberate omissions. An input's
 * localised default ("Submit" for `<input type="submit">` with no value) is not
 * invented here, because the string depends on the page's language and a wrong one
 * is worse than an empty name a host can fix. `aria-describedby` is not consulted,
 * because a description is not a name.
 */
export function accessibleNameOf(node: DescribedElement, scope?: NameScope): string {
  return collapse(nameOf(node, { scope, inLabelledBy: false, depth: 0 }));
}

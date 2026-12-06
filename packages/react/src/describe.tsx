// Descriptions as React elements.
//
// A description (`{ tag, attrs, on, children }` | string | number) is the kit's
// framework-free markup: the description children a host passes, the icons
// `@bevelo/icons` returns. This module renders one as React elements
// (`descriptionNode`, `descriptionNodes`) and translates a description's
// attributes into React props (`reactAttributes`), which the headless adapter
// also uses for the attributes a primitive writes on a part.
//
// The mapping is deliberately mechanical: attributes are HTML attributes, so the
// only translations are the names React spells differently (`class`, `for`,
// `tabindex`, ...) and `style`, which React takes as an object and a description
// carries as text.
//
// Internal: not exported from any public subpath.

import { createElement, Fragment } from "react";
import type { ReactNode } from "react";
import { isDescriptionList } from "@bevelo/core";
import type { AttrValue, Child, Description } from "@bevelo/core";

/** HTML attribute -> the prop name React wants. */
const REACT_ATTRIBUTES: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  tabindex: "tabIndex",
  colspan: "colSpan",
  rowspan: "rowSpan",
  datetime: "dateTime",
  cellpadding: "cellPadding",
  cellspacing: "cellSpacing",
  frameborder: "frameBorder",
  hreflang: "hrefLang",
  allowfullscreen: "allowFullScreen",
  readonly: "readOnly",
  maxlength: "maxLength",
  minlength: "minLength",
  autocomplete: "autoComplete",
  autocorrect: "autoCorrect",
  autocapitalize: "autoCapitalize",
  autofocus: "autoFocus",
  autoplay: "autoPlay",
  enctype: "encType",
  formaction: "formAction",
  inputmode: "inputMode",
  enterkeyhint: "enterKeyHint",
  contenteditable: "contentEditable",
  crossorigin: "crossOrigin",
  novalidate: "noValidate",
  playsinline: "playsInline",
  referrerpolicy: "referrerPolicy",
  spellcheck: "spellCheck",
  srcdoc: "srcDoc",
  srclang: "srcLang",
  usemap: "useMap",
  srcset: "srcSet",
  // SVG attributes React spells in camelCase. The icon set emits a few of these,
  // and a lowercase one is dropped with a warning rather than applied.
  "stroke-width": "strokeWidth",
  "stroke-linecap": "strokeLinecap",
  "stroke-linejoin": "strokeLinejoin",
  "stroke-dasharray": "strokeDasharray",
  "stroke-dashoffset": "strokeDashoffset",
  "stroke-miterlimit": "strokeMiterlimit",
  "stroke-opacity": "strokeOpacity",
  "fill-rule": "fillRule",
  "fill-opacity": "fillOpacity",
  "clip-rule": "clipRule",
  "clip-path": "clipPath",
  "text-anchor": "textAnchor",
  "font-family": "fontFamily",
  "font-size": "fontSize",
  "font-weight": "fontWeight",
  "stop-color": "stopColor",
  "stop-opacity": "stopOpacity",
  "dominant-baseline": "dominantBaseline",
  "paint-order": "paintOrder",
  "vector-effect": "vectorEffect",
  "shape-rendering": "shapeRendering",
  "marker-end": "markerEnd",
  "marker-start": "markerStart",
  "marker-mid": "markerMid",
};

/**
 * Boolean attributes: HTML has no value for them, and React wants the boolean
 * rather than an empty string (`inert=""` is read as false there, which is how a
 * closed dialog would come back interactive in the server markup).
 */
const BOOLEAN_ATTRIBUTES = new Set([
  "allowfullscreen",
  "async",
  "autofocus",
  "autoplay",
  "checked",
  "controls",
  "default",
  "defer",
  "disabled",
  "formnovalidate",
  "hidden",
  "inert",
  "loop",
  "multiple",
  "muted",
  "novalidate",
  "open",
  "playsinline",
  "readonly",
  "required",
  "reversed",
  "selected",
]);

/** Split CSS declarations on `;`, ignoring semicolons inside quotes or `url(...)`. */
function splitStyleDeclarations(style: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let quote = "";
  let parenDepth = 0;
  for (let i = 0; i < style.length; i += 1) {
    const ch = style[i]!;
    if (quote !== "") {
      if (ch === "\\" && i + 1 < style.length) {
        i += 1;
      } else if (ch === quote) {
        quote = "";
      }
      continue;
    }
    if (ch === "\"" || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")" && parenDepth > 0) {
      parenDepth -= 1;
    } else if (ch === ";" && parenDepth === 0) {
      parts.push(style.slice(start, i));
      start = i + 1;
    }
  }
  if (start < style.length) {
    parts.push(style.slice(start));
  }
  return parts;
}

/** Split a `style` attribute into the object React expects. */
function styleObject(style: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const declaration of splitStyleDeclarations(style)) {
    const index = declaration.indexOf(":");
    if (index === -1) {
      continue;
    }
    const property = declaration.slice(0, index).trim();
    const value = declaration.slice(index + 1).trim();
    if (property === "" || value === "") {
      continue;
    }
    // A custom property keeps its name exactly. The camelCase rule below is for CSS
    // property names, which React spells in JS camelCase; a custom property is an
    // identifier, and React writes it through `setProperty`. Through that rule
    // `--color-area-background` would become `ColorAreaBackground`, an unknown
    // style key, and the declaration would never reach the DOM.
    if (property.startsWith("--")) {
      out[property] = value;
      continue;
    }
    // `background-color` and `-webkit-line-clamp` both become camelCase, and a
    // leading dash turns the vendor prefix into the capital (`WebkitLineClamp`),
    // except `-ms-`, which React spells in lower case (`msTransform`).
    const name = property
      .replace(/^-ms-/u, "ms-")
      .replace(/-([a-z])/gu, (_match, letter: string) => letter.toUpperCase());
    out[name] = value;
  }
  return out;
}

type ReactAttributes = Record<string, unknown>;

/**
 * Attributes that make a form field *controlled* in React's eyes.
 *
 * The description carries the value the element starts with, and nothing here
 * hands React an `onChange` — so a `value` prop would make React warn about a
 * field with no change handler and treat it as read-only. The value is initial
 * state, which is exactly what `defaultValue` means.
 */
const INITIAL_VALUE_ATTRIBUTES = new Set(["value", "checked", "selected"]);

/**
 * The React props for a description's attributes.
 *
 * Exported because the primitive layer hands a part's attributes to a host's own
 * element, which needs the same translation as a rendered description, or the
 * two paths would spell the same component differently.
 */
export function reactAttributes(
  tag: string,
  attrs: Record<string, AttrValue> | undefined,
): ReactAttributes {
  const out: ReactAttributes = {};
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    // Initial state before boolean attributes: `checked` is both, and React wants
    // `defaultChecked` (a boolean) rather than a bare `checked`.
    if (INITIAL_VALUE_ATTRIBUTES.has(name) && /^(input|textarea|select|option)$/iu.test(tag)) {
      out[name === "value" ? "defaultValue" : name === "checked" ? "defaultChecked" : "defaultSelected"] =
        value === true ? true : String(value);
      continue;
    }
    const lower = name.toLowerCase();
    if (BOOLEAN_ATTRIBUTES.has(lower) && (value === "" || value === true)) {
      out[REACT_ATTRIBUTES[lower] ?? name] = true;
      continue;
    }
    if (name === "style") {
      out["style"] = typeof value === "string" ? styleObject(value) : value;
      continue;
    }
    // The DOM renderer writes `true` as an empty attribute; do the same, because
    // React would otherwise read it as a boolean prop (`disabled={true}` is fine,
    // but `aria-hidden={true}` differs from `aria-hidden=""`).
    if (value === true) {
      out[REACT_ATTRIBUTES[name] ?? name] = "";
      continue;
    }
    out[REACT_ATTRIBUTES[name] ?? name] = value;
  }
  return out;
}

function childNode(child: Child, index: number): ReactNode {
  if (child === null || child === undefined || child === false) {
    return null;
  }
  if (typeof child === "string" || typeof child === "number") {
    return child;
  }
  return descriptionNode(child, index);
}

/**
 * Whether a value is a description list: description objects and plain text,
 * never React elements.
 */
export { isDescriptionList } from "@bevelo/core";

/**
 * One description as a React element.
 *
 * A portalled description is rendered where it is: the server cannot move a node
 * to the layer root, and the client does that once the component mounts. A
 * `<svg>` subtree works because React creates elements in the namespace their tag
 * names.
 */
export function descriptionNode(description: Child, key?: number | string): ReactNode {
  if (description === null || description === undefined || description === false) {
    return null;
  }
  if (typeof description === "string" || typeof description === "number") {
    return description;
  }
  const children = description.children ?? [];
  const props: ReactAttributes = {
    ...reactAttributes(description.tag, description.attrs),
    key: description.key ?? key ?? undefined,
  };
  if (children.length === 0) {
    return createElement(description.tag, props);
  }
  return createElement(
    description.tag,
    props,
    children.map((child, index) => childNode(child, index)),
  );
}

/**
 * A description with more than one root as a fragment, a single root as itself.
 *
 * A component's `view()` always returns one root, so this exists for the cases
 * where a caller maps a list (a row renderer, an option list) and has to hand
 * React one node.
 */
export function descriptionNodes(children: readonly Child[] | undefined): ReactNode {
  const nodes = (children ?? []).map((child, index) => childNode(child, index));
  if (nodes.length === 1) {
    return nodes[0];
  }
  return createElement(Fragment, null, nodes);
}

/** Renders indicator content directly when React nodes, or converts a description list. */
export function renderMarkContent(indicator: ReactNode | readonly Child[]): ReactNode {
  if (!isDescriptionList(indicator)) {
    return indicator as ReactNode;
  }
  return indicator.map((child, index) =>
    typeof child === "string" || typeof child === "number"
      ? child
      : descriptionNode(child as Description, index),
  );
}

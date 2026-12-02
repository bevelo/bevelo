// React nodes into the kit's description children.
//
// Twelve components take their content as `readonly Child[]` — a description
// tree the renderer owns ({ tag, attrs, on, children, key, ref } | string |
// number | null | false) — because the instance builds and patches its own DOM.
// A React host, however, writes JSX: <Dialog>Hello</Dialog>, or a kit <Button>
// inside a popover panel. This module is that seam: it turns a React node tree
// into the description children those props expect.
//
// Decisions worth naming:
//
// 1. Only real DOM elements convert. An element with a string type (div, span,
//    kbd, a custom element) becomes a Description; an element whose type is a
//    function, a class or a memo/forwardRef wrapper is refused with a message
//    that says what to do instead. The renderer cannot mount a React tree inside
//    the DOM it owns, and a converter that pretended otherwise would render the
//    component's JSX *nowhere*: a silent hole in the page is worse than a
//    failure at the call site.
// 2. Attributes are the contract, so only React's prop names that are not
//    attribute names are translated: `className` → `class`, `htmlFor` → `for`,
//    and an `onX` function → the DOM event type (`onClick` → "click",
//    `onKeyDown` → "keydown"). Everything else is written as an attribute,
//    which is exactly what render.ts does.
// 3. `style` is refused, not dropped: the kit never writes inline styles (state
//    reaches CSS through data-*/aria-*) and a style object is a promise the
//    renderer cannot keep. A value that cannot become an attribute (an object, a
//    function that is not an `on` handler) is refused for the same reason.
// 4. A description is already a valid Child, so it passes through untouched.
//    Conversion is idempotent: a host that already builds Child[] (the way the
//    kit worked before an adapter existed) keeps working, and converting twice
//    gives the same tree as converting once.
// 5. Refusal is reported two ways: `toChildren` throws with a message that names
//    the prop and the fix, and `hasUnsupportedContent` returns the short reason
//    without throwing, so a host rendering user-provided content can check
//    before it renders.
// 6. A named slot prop is a different channel, not an exception to this one: a
//    slot (`action`, `footer`, `leading`, `icon`, ...) is a node the component's
//    description hands over, so the adapter can mount React into it (./slot), while
//    `children` is a tree the renderer builds and patches itself and a React
//    element there has nowhere to live. Completing the converter to accept
//    components would not make the slot work - it would hide the failure of the
//    content channel by rendering the component's JSX nowhere.
//
// @stable — follows semver.

import { Fragment, isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";
import type { AttrValue, Child, Description } from "@bevelo/core";

type UnknownRecord = Record<string, unknown>;

/** React props React uses itself: they are not attributes, so they never copy. */
const RESERVED: ReadonlySet<string> = new Set(["children", "key", "ref"]);

/** React prop names that differ from the attribute they stand for. */
const ATTR_NAMES: Readonly<Record<string, string>> = {
  className: "class",
  htmlFor: "for",
};

/** React event props whose DOM event type is not the lowercased name. */
const IRREGULAR_EVENT_TYPES: Readonly<Record<string, string>> = {
  doubleclick: "dblclick",
};

/**
 * What the converter refuses, carrying a short reason next to the throwable
 * message. `hasUnsupportedContent` returns the reason; a host logging the
 * thrown error reads the message.
 */
class UnsupportedContentError extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = "UnsupportedContentError";
  }
}

/**
 * Converts React nodes to the description children a `children: prop.list()`
 * prop takes.
 *
 * Text and numbers become text children, arrays and fragments are flattened,
 * `null`/`undefined`/booleans disappear, a DOM element becomes a Description,
 * and anything the renderer could not reproduce (a React component, a portal, a
 * style object) throws a message that names the prop and the alternative.
 */
export function toChildren(node: ReactNode | readonly Child[]): Child[] {
  const children: Child[] = [];
  convert(node, children);
  return children;
}

/**
 * A short reason when the node tree holds something `toChildren` refuses, or
 * `undefined` when the whole tree converts. Never throws: a host that renders
 * user-provided content can check first and fall back to plain text.
 */
export function hasUnsupportedContent(node: ReactNode): string | undefined {
  try {
    toChildren(node);
    return undefined;
  } catch (error) {
    if (error instanceof UnsupportedContentError) {
      return error.reason;
    }
    return error instanceof Error ? error.message : "content that cannot be converted";
  }
}

function convert(node: unknown, into: Child[]): void {
  if (node === null || node === undefined || typeof node === "boolean") {
    return;
  }
  if (typeof node === "string" || typeof node === "number") {
    into.push(node);
    return;
  }
  if (typeof node === "bigint") {
    // A bigint is a valid React child; it reaches the page as text.
    into.push(String(node));
    return;
  }
  if (typeof node === "function") {
    throw new UnsupportedContentError(
      "a function is not children",
      "toChildren: a function was passed where content belongs. Write it as <Component /> instead: a function child is not a description and cannot be inserted into the DOM.",
    );
  }
  if (Array.isArray(node)) {
    for (const item of node as readonly unknown[]) {
      convert(item, into);
    }
    return;
  }
  if (isValidElement(node)) {
    convertElement(node as ReactElement<unknown>, into);
    return;
  }
  if (typeof node === "object" && node !== null) {
    if (isIterable(node)) {
      for (const item of node) {
        convert(item, into);
      }
      return;
    }
    if (isDescription(node)) {
      // Already content: a description is exactly what the prop wants.
      into.push(node);
      return;
    }
    if (typeof (node as UnknownRecord)["$$typeof"] === "symbol") {
      throw new UnsupportedContentError(
        "a portal",
        "toChildren: createPortal(...) cannot become a description child: the kit's renderer decides where its own DOM lives, so a React portal has nowhere to go. Render the portalled content outside the kit component, or pass description children.",
      );
    }
    if (isThenable(node)) {
      throw new UnsupportedContentError(
        "a promise",
        "toChildren: a promise cannot be a description child because the renderer writes the DOM synchronously. Resolve it first and pass the value.",
      );
    }
  }
  throw new UnsupportedContentError(
    `a value of type ${typeof node}`,
    `toChildren: a value of type ${typeof node} cannot be a child. Content is text, a number, a DOM element or a description ({ tag, attrs, on, children }); convert the value to one of those first.`,
  );
}

function convertElement(element: ReactElement<unknown>, into: Child[]): void {
  const type = element.type;
  if (type === Fragment) {
    // A fragment is not an element the renderer can copy: it is only its
    // children, so it flattens into the parent's list.
    convert((element.props as UnknownRecord)["children"], into);
    return;
  }
  if (typeof type !== "string") {
    const name = componentName(type);
    // Quoted, not written as <Name>: the kit's definitions are lowercase
    // ("button"), and "<button> is a React component" would read like a DOM tag.
    throw new UnsupportedContentError(
      `the "${name}" component`,
      `toChildren: "${name}" is a React component and cannot become a description child. The kit's renderer builds and patches the DOM of the components it renders, so it cannot mount a React tree inside them: render "${name}" next to the kit component (outside its children), or pass description children ({ tag, attrs, on, children } | string | number).`,
    );
  }

  const props = element.props as UnknownRecord;
  const attrs: Record<string, AttrValue> = {};
  const on: Record<string, (event: Event) => void> = {};

  for (const [name, value] of Object.entries(props)) {
    if (RESERVED.has(name)) {
      continue;
    }
    if (value === undefined || value === null) {
      continue;
    }
    if (name === "style") {
      throw styleError(type);
    }
    if (typeof value === "function") {
      if (!name.startsWith("on")) {
        throw new UnsupportedContentError(
          `the "${name}" prop on <${type}> is a function`,
          `toChildren: the "${name}" prop on <${type}> is a function, which is neither an attribute nor an event handler. Name event handlers onX (onClick, onKeyDown) so they become listeners; other functions cannot be written to the DOM.`,
        );
      }
      if (name.endsWith("Capture")) {
        throw new UnsupportedContentError(
          `the "${name}" prop on <${type}> is a capture-phase handler`,
          `toChildren: the "${name}" prop on <${type}> is a capture-phase React handler, which the description's listener map cannot express (it names the DOM event type only). Use the bubbling handler (on${name.slice(2, -"Capture".length)}) instead.`,
        );
      }
      on[eventType(name)] = value as (event: Event) => void;
      continue;
    }
    attrs[ATTR_NAMES[name] ?? name] = attribute(type, name, value);
  }

  const description: Description = { tag: type };
  if (Object.keys(attrs).length > 0) {
    description.attrs = attrs;
  }
  if (Object.keys(on).length > 0) {
    description.on = on;
  }
  const key: unknown = element.key;
  if (typeof key === "string") {
    description.key = key;
  } else if (typeof key === "number") {
    // React stringifies keys at creation time; this is the belt-and-braces path.
    description.key = key;
  }
  const content = props["children"];
  if (content !== undefined && content !== null) {
    const children: Child[] = [];
    convert(content, children);
    if (children.length > 0) {
      description.children = children;
    }
  }
  into.push(description);
}

/** The DOM event type an `on`-prefixed React prop stands for. */
function eventType(prop: string): string {
  const name = prop.slice(2).toLowerCase();
  return IRREGULAR_EVENT_TYPES[name] ?? name;
}

/** One attribute, or a refusal naming the prop when it cannot be written. */
function attribute(tag: string, name: string, value: unknown): AttrValue {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  throw new UnsupportedContentError(
    `the "${name}" prop on <${tag}> cannot be an attribute`,
    `toChildren: the "${name}" prop on <${tag}> is ${describe(value)}, which the kit's renderer cannot write as an attribute. Attributes are strings, numbers and booleans; turn the value into one of those, or keep it outside the description content.`,
  );
}

function styleError(tag: string): UnsupportedContentError {
  return new UnsupportedContentError(
    `the "style" prop on <${tag}> is not supported`,
    `toChildren: the "style" prop on <${tag}> is not supported. The kit styles through attributes (data-*, aria-*) and a stylesheet, never inline styles, so a style object is a promise the renderer cannot keep. Move the declaration to CSS keyed on a data-* attribute, or pass description children.`,
  );
}

function describe(value: unknown): string {
  if (Array.isArray(value)) {
    return "an array";
  }
  if (typeof value === "object") {
    return "an object";
  }
  return `a ${typeof value}`;
}

function isDescription(value: unknown): value is Description {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const tag = (value as UnknownRecord)["tag"];
  return typeof tag === "string" && tag !== "";
}

function isIterable(value: object): value is Iterable<unknown> {
  return typeof (value as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function";
}

function isThenable(value: object): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown }).then === "function";
}

/**
 * The name a refusal reports. A function component or class has one; memo and
 * forwardRef wrap the component in an object, so the wrapped type is read.
 */
function componentName(type: ReactElement["type"]): string {
  let current: unknown = type;
  for (let depth = 0; depth < 4; depth += 1) {
    if (current === undefined || current === null) {
      break;
    }
    const candidate = current as {
      displayName?: unknown;
      name?: unknown;
      type?: unknown;
      render?: unknown;
    };
    if (typeof candidate.displayName === "string" && candidate.displayName !== "") {
      return candidate.displayName;
    }
    if (typeof candidate.name === "string" && candidate.name !== "") {
      return candidate.name;
    }
    const inner = candidate.type ?? candidate.render;
    if (inner === undefined || inner === current) {
      break;
    }
    current = inner;
  }
  return "Unknown";
}

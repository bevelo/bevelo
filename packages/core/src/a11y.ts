// Accessible role and accessible name: the two derivations everything else asks
// for.
//
// They live in core rather than in the test toolkit because they are not a test
// concern: the agent layer needs them to describe what is on screen, and a checker
// that disagreed with the thing it checks would be worse than no checker.
// `@bevelo/testing` re-exports both, so a component test keeps writing
// `accessibleName(element)`.
//
// The name computation itself is foundation/text-name's, a function of a described
// element; this file is its adapter and reads the live tree. Keeping one
// implementation means the checker, the agent and the docs compute the same name.
// Role stays here because mapping a tag to its implicit role is a fact about the
// element, not a name source, and because two of the tags (form, section) need the
// name to decide whether they have a role at all.
//
// @stable

import {
  accessibleNameOf,
  type DescribedElement,
  type NameScope,
} from "./foundation/text-name";

/**
 * The attributes the name computation reads. Gathered by name rather than copied
 * wholesale: a described subtree is built for every element that is named, and
 * copying every data attribute of every node would make one snapshot cost the page.
 */
const READ_ATTRIBUTES = [
  "role",
  "aria-label",
  "aria-labelledby",
  "aria-hidden",
  "alt",
  "hidden",
  "value",
  "title",
  "placeholder",
  "type",
] as const;

/** Tags a native label can name. The property exists on exactly these; scanning the
 * document for `label[for]` for any other element would cost a layout-free query per
 * name and never find one. */
const LABELABLE = /* @__PURE__ */ new Set(["button", "input", "meter", "output", "progress", "select", "textarea"]);

/** How deep a described subtree goes. The computation gives up at the same depth, so
 * describing further would only spend memory on a name nobody reads. */
const MAX_DESCRIBE_DEPTH = 8;

/**
 * Resolves an id in the tree the element lives in.
 *
 * Asked of the node's own shapes rather than with `instanceof Document`: this runs
 * on a server too (the agent describes what a disposed component held, and a build
 * step may have a partial DOM), and a missing global constructor would turn a
 * description into a crash.
 */
function elementById(element: Element, id: string): Element | undefined {
  const rootNode = element.getRootNode() as Node & {
    getElementById?: (value: string) => Element | null;
    querySelectorAll?: (selector: string) => ArrayLike<Element>;
  };
  if (typeof rootNode.getElementById === "function") {
    const found = rootNode.getElementById(id);
    if (found !== null && found !== undefined) {
      return found;
    }
  }
  if (typeof rootNode.querySelectorAll === "function") {
    for (const candidate of Array.from(rootNode.querySelectorAll("[id]"))) {
      if (candidate.id === id) {
        return candidate;
      }
    }
  }
  // A detached element is its own scope.
  if (element.id === id) {
    return element;
  }
  for (const candidate of Array.from(element.querySelectorAll("[id]"))) {
    if (candidate.id === id) {
      return candidate;
    }
  }
  return undefined;
}

/** The explicit role attribute, first token only: the rest are fallbacks the browser
 * uses when the first role's required properties are missing, and naming does not
 * need them. */
function explicitRole(element: Element): string | undefined {
  const explicit = element.getAttribute("role");
  if (explicit === null) {
    return undefined;
  }
  const first = explicit.trim().split(/\s+/u)[0];
  return first === undefined || first === "" ? undefined : first.toLowerCase();
}

/** The text of the `<label>` a control is named by: what it wraps, or the one that
 * points at it. A control with neither has no native label. */
function associatedLabelText(element: Element): string | undefined {
  if (!LABELABLE.has(element.tagName.toLowerCase())) {
    return undefined;
  }
  const labels = (element as { labels?: ArrayLike<HTMLElement> | null }).labels;
  const associated = labels ?? null;
  if (associated !== null && associated.length > 0) {
    const text = Array.from(associated)
      .map((label) => label.textContent ?? "")
      .filter((part) => part.trim() !== "")
      .join(" ");
    if (text.trim() !== "") {
      return text;
    }
  }
  const id = element.getAttribute("id");
  if (id === null || id === "") {
    return undefined;
  }
  for (const label of element.ownerDocument.querySelectorAll("label[for]")) {
    if (label.getAttribute("for") !== id) {
      continue;
    }
    const text = label.textContent ?? "";
    if (text.trim() !== "") {
      return text;
    }
  }
  return undefined;
}

/**
 * A described element: the tag, the attributes the computation reads, the resolved
 * role, the native label and the children, recursively.
 *
 * A comment node and a text node are different to a name and both are cheap here:
 * comments are dropped because their text is not content, and text is kept as it is
 * because the computation collapses the whitespace once, at the end.
 */
function describe(element: Element, depth: number): DescribedElement {
  const attributes: Record<string, string> = {};
  for (const name of READ_ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (value !== null) {
      attributes[name] = value;
    }
  }
  const children: (DescribedElement | string)[] = [];
  if (depth < MAX_DESCRIBE_DEPTH) {
    for (const node of Array.from(element.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.nodeValue;
        if (text !== null && text !== "") {
          children.push(text);
        }
        continue;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        children.push(describe(node as Element, depth + 1));
      }
    }
  }
  const label = associatedLabelText(element);
  const role = explicitRole(element) ?? roleFromTag(element);
  return {
    tag: element.tagName.toLowerCase(),
    attributes,
    children,
    ...(label === undefined ? {} : { label }),
    ...(role === undefined ? {} : { role }),
    ...(depth > 0 && isLaidOutAsBlock(element) ? { block: true } : {}),
  };
}

/** Whether the page lays an element out as its own box, which a browser's name
 * computation spaces like a block. An inline span styled `display: block` or
 * placed in a flex row reads as its own words. Without a layout (a server, a
 * detached tree) the tag decides alone. */
export function isLaidOutAsBlock(element: Element): boolean {
  if (!element.isConnected) {
    return false;
  }
  const view = element.ownerDocument.defaultView;
  if (view === null || typeof view.getComputedStyle !== "function") {
    return false;
  }
  const display = view.getComputedStyle(element).display;
  return display !== "" && display !== "contents" && !display.startsWith("inline");
}

/** A scope that describes a target only when a labelledby actually points at it, and
 * once per name: walking the whole tree up front would make one name cost the page. */
function scopeFor(element: Element): NameScope {
  const described = new Map<string, DescribedElement | undefined>();
  return {
    get(id: string): DescribedElement | undefined {
      if (described.has(id)) {
        return described.get(id);
      }
      const target = elementById(element, id);
      const description = target === undefined ? undefined : describe(target, 0);
      described.set(id, description);
      return description;
    },
  };
}

/**
 * The accessible name, computed by foundation/text-name over a description of this
 * element and the elements its `aria-labelledby` points at.
 *
 * `aria-describedby` is deliberately not consulted: a description is not a name.
 */
export function accessibleName(element: Element): string {
  return accessibleNameOf(describe(element, 0), scopeFor(element));
}

/**
 * The explicit role, or the implicit role of the tag. A form and a section get a role
 * only when they have a name — that is the rule that keeps every unnamed section out
 * of a reader's landmark list — which is why they are the two entries that need the
 * name computation, and the two that go last.
 */
export function accessibleRole(element: Element): string | undefined {
  const explicit = explicitRole(element);
  if (explicit !== undefined) {
    return explicit;
  }
  const tag = element.tagName.toLowerCase();
  if (tag === "form" || tag === "section") {
    if (accessibleName(element) === "") {
      return undefined;
    }
    return tag === "form" ? "form" : "region";
  }
  return roleFromTag(element);
}

/** The role a tag implies, from HTML-AAM's table. Form and section are handled by
 * `accessibleRole`, because their role depends on whether they have a name. */
function roleFromTag(element: Element): string | undefined {
  const tag = element.tagName.toLowerCase();
  switch (tag) {
    case "a":
    case "area":
      return element.hasAttribute("href") ? "link" : undefined;
    case "article":
      return "article";
    case "aside":
      return "complementary";
    case "blockquote":
      return "blockquote";
    case "button":
      return "button";
    case "caption":
      return "caption";
    case "details":
      return "group";
    case "dialog":
      return "dialog";
    case "fieldset":
      return "group";
    case "figure":
      return "figure";
    case "footer":
      return "contentinfo";
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6":
      return "heading";
    case "header":
      return "banner";
    case "hr":
      return "separator";
    case "img":
      return element.getAttribute("alt") === "" ? "presentation" : "img";
    case "input": {
      const type = (element.getAttribute("type") ?? "text").toLowerCase();
      switch (type) {
        case "button":
        case "image":
        case "reset":
        case "submit":
          return "button";
        case "checkbox":
          return "checkbox";
        case "radio":
          return "radio";
        case "range":
          return "slider";
        case "number":
          return "spinbutton";
        case "search":
          return "searchbox";
        case "email":
        case "password":
        case "tel":
        case "text":
        case "url":
          return "textbox";
        default:
          return undefined;
      }
    }
    case "li":
      return "listitem";
    case "main":
      return "main";
    case "menu":
    case "ol":
    case "ul":
      return "list";
    case "meter":
      return "meter";
    case "nav":
      return "navigation";
    case "optgroup":
      return "group";
    case "option":
      return "option";
    case "output":
      return "status";
    case "p":
      return "paragraph";
    case "progress":
      return "progressbar";
    case "select": {
      const size = Number(element.getAttribute("size") ?? "0");
      return element.hasAttribute("multiple") || size > 1 ? "listbox" : "combobox";
    }
    case "summary":
      return "button";
    case "table":
      return "table";
    case "tbody":
    case "tfoot":
    case "thead":
      return "rowgroup";
    case "td":
      return "cell";
    case "textarea":
      return "textbox";
    case "th":
      return element.getAttribute("scope") === "row" ? "rowheader" : "columnheader";
    case "tr":
      return "row";
    default:
      return undefined;
  }
}

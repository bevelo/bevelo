// Accessible role and accessible name: the two derivations everything else asks
// for.
//
// They live in core rather than in the test toolkit because they are not a test
// concern: the agent layer needs them to describe what is on screen, and a
// checker that disagreed with the thing it checks would be worse than no checker.
// `@ui-kit/testing` re-exports both, so a component test keeps writing
// `accessibleName(element)`.
//
// The implementation is a deliberate subset of the ARIA computation: the
// sources the kit's own components use (aria-labelledby, aria-label, a native
// label, alt, value, contents, title, placeholder) and the implicit roles of the
// elements they render. It is not a general accname implementation — it does not
// concatenate `aria-labelledby` targets with spaces the way a browser does for
// mixed content, for instance.
//
// @stable — follows semver.

/** Whitespace normalisation: what a screen reader says, not the text nodes that
 * produced it. */
function normalizeName(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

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

/**
 * The accessible name, from the three sources the kit promises: aria-label,
 * aria-labelledby (in token order), then the element's text content.
 *
 * aria-describedby is deliberately not consulted: a description is not a name.
 */
export function accessibleName(element: Element): string {
  // The order is the accessible name computation's: aria-labelledby, then
  // aria-label, then the native label, then the tag's own fallbacks, then
  // contents. Getting this wrong in the checker is worse than getting it wrong
  // in a component, because every component test reads its answer.
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy !== null) {
    const parts = labelledBy
      .trim()
      .split(/\s+/u)
      .filter((token) => token !== "")
      .map((token) => elementById(element, token)?.textContent ?? "")
      .filter((text) => normalizeName(text) !== "");
    if (parts.length > 0) {
      return normalizeName(parts.join(" "));
    }
  }
  const label = element.getAttribute("aria-label");
  if (label !== null && normalizeName(label) !== "") {
    return normalizeName(label);
  }
  const associated = associatedLabelText(element);
  if (associated !== "") {
    return associated;
  }
  // `<img alt>` and `<input type=image alt>`: an image's only name.
  const alt = element.getAttribute("alt");
  if (alt !== null && normalizeName(alt) !== "") {
    return normalizeName(alt);
  }
  // A button-shaped input has no contents, so its value is its name.
  const value = element.getAttribute("value");
  if (value !== null && value !== "" && /^input$/iu.test(element.tagName)) {
    return normalizeName(value);
  }
  const contents = normalizeName(element.textContent ?? "");
  if (contents !== "") {
    return contents;
  }
  // Last resort, and the only one left for a control with no content: a title
  // is a name, a placeholder is a name fallback.
  return normalizeName(element.getAttribute("title") ?? element.getAttribute("placeholder") ?? "");
}

/** The text of the `<label>` a control is named by: its own, or the one that
 * points at it. A control with neither has no native label. */
function associatedLabelText(element: Element): string {
  const labels = (element as { labels?: ArrayLike<HTMLElement> | null }).labels;
  const associated = labels ?? null;
  if (associated !== null && associated.length > 0) {
    const text = Array.from(associated)
      .map((label) => normalizeName(label.textContent ?? ""))
      .filter((part) => part !== "")
      .join(" ");
    if (text !== "") {
      return text;
    }
  }
  const id = element.getAttribute("id");
  if (id === null || id === "") {
    return "";
  }
  for (const label of element.ownerDocument.querySelectorAll("label[for]")) {
    if (label.getAttribute("for") !== id) {
      continue;
    }
    const text = normalizeName(label.textContent ?? "");
    if (text !== "") {
      return text;
    }
  }
  return "";
}

/** The explicit role, or the implicit role of the tag. */
export function accessibleRole(element: Element): string | undefined {
  const explicit = element.getAttribute("role");
  if (explicit !== null) {
    const first = explicit.trim().split(/\s+/u)[0];
    if (first !== undefined && first !== "") {
      return first.toLowerCase();
    }
  }
  return implicitRole(element);
}

function implicitRole(element: Element): string | undefined {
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
    case "form":
      return accessibleName(element) === "" ? undefined : "form";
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
    case "section":
      return accessibleName(element) === "" ? undefined : "region";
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

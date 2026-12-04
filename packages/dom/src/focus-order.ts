// Which elements Tab stops on, and in what order.
//
// Two orders matter. Document order is what "the first field" means when a
// panel opens and what "the element after the trigger" means when focus is
// handed back. Tab order is what the browser walks: every scope (the document,
// each shadow root, each slot) visits its positive tabindex values first,
// lowest first, then the rest in document order, and a shadow tree under an
// inert or tabindex -1 host is skipped whole. A focus trap that wraps at the
// ends of document order wraps at the wrong elements whenever the two differ.

/** The elements the APG treats as tabbable, before filtering. */
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  "iframe",
  "object",
  "embed",
  "summary",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]",
].join(",");

export function parentOrShadowHost(element: Element): Element | null {
  const parent = element.parentElement;
  if (parent) {
    return parent;
  }
  const root = element.getRootNode();
  if (typeof ShadowRoot !== "undefined" && root instanceof ShadowRoot) {
    return root.host;
  }
  return null;
}

export function deepActiveElement(doc: Document): Element | null {
  let current = doc.activeElement;
  while (current !== null && "shadowRoot" in current && current.shadowRoot?.activeElement) {
    current = current.shadowRoot.activeElement;
  }
  return current;
}

/** Containment across shadow boundaries: a node in a shadow tree is inside its host's ancestors. */
export function composedContains(root: Node, target: Node): boolean {
  let current: Node | null = target;
  while (current !== null) {
    if (current === root) {
      return true;
    }
    if (current instanceof Element) {
      current = parentOrShadowHost(current);
    } else {
      const parent: Node | null = current.parentNode;
      if (parent !== null) {
        current = parent;
      } else {
        const rootNode = current.getRootNode();
        current =
          typeof ShadowRoot !== "undefined" && rootNode instanceof ShadowRoot
            ? rootNode.host
            : null;
      }
    }
  }
  return false;
}

export function isDisabledForFocus(element: HTMLElement): boolean {
  // The kit expresses "disabled but still focusable" as aria-disabled, so it has
  // to count here as well as the native attribute.
  if (element.getAttribute("aria-disabled") === "true") {
    return true;
  }
  try {
    return element.matches(":disabled");
  } catch {
    // An engine without :disabled support; nothing else declares disabledness.
    return false;
  }
}

export function isRendered(element: HTMLElement): boolean {
  if (!element.isConnected) {
    return false;
  }
  const view = element.ownerDocument.defaultView;
  let node: Element | null = element;
  while (node) {
    if (node.hasAttribute("hidden") || node.hasAttribute("inert")) {
      return false;
    }
    if (node.getAttribute("aria-hidden") === "true") {
      return false;
    }
    const style = view?.getComputedStyle(node);
    if (style) {
      // display is not inherited, so every ancestor has to be checked; visibility
      // is inherited, but jsdom reports it the same way and one walk serves both.
      if (style.display === "none") {
        return false;
      }
      if (style.visibility === "hidden" || style.visibility === "collapse") {
        return false;
      }
    }
    node = parentOrShadowHost(node);
  }
  // The conventional `offsetParent !== null` test is deliberately absent: jsdom
  // never implements offsetParent, and a position:fixed element has a null
  // offsetParent in a real browser, so that test would hide exactly the content
  // overlays are made of. Computed style is what a stylesheet actually says.
  return true;
}

/**
 * The radios Tab treats as one stop with this one: same name, same form, and,
 * outside a form, the same document or shadow root.
 */
export function radioGroup(element: Element): HTMLInputElement[] {
  if (!(element instanceof HTMLInputElement) || element.type !== "radio" || element.name === "") {
    return [];
  }
  const scope = element.form
    ? Array.from(element.form.elements)
    : Array.from((element.getRootNode() as ParentNode).querySelectorAll("input[type='radio']"));
  return scope.filter(
    (radio): radio is HTMLInputElement =>
      radio instanceof HTMLInputElement &&
      radio.type === "radio" &&
      radio.name === element.name &&
      radio.form === element.form,
  );
}

function takesTab(element: HTMLElement): boolean {
  return element.tabIndex >= 0 && !isDisabledForFocus(element) && isRendered(element);
}

/**
 * Whether Tab stops on the element. A radio group is one stop: its checked
 * radio, or every radio while the checked one cannot take focus (it is behind
 * a modal, say), which is what the browser does.
 */
export function isTabbable(element: Element): element is HTMLElement {
  if (!(element instanceof HTMLElement) || !element.matches(FOCUSABLE_SELECTOR) || !takesTab(element)) {
    return false;
  }
  if ((element as HTMLInputElement).checked) {
    return true;
  }
  return !radioGroup(element).some((radio) => radio.checked && takesTab(radio));
}

function childrenOf(container: Element | ShadowRoot): Element[] {
  const raw = container.children as unknown;
  if (raw !== undefined && raw !== null && typeof (raw as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function") {
    return Array.from(raw as Iterable<Element>);
  }
  return Array.from(container.childNodes).filter((node): node is Element => node.nodeType === 1);
}

/** Whether Tab skips everything under the element, shadow tree included. */
function skipsSubtree(element: Element): boolean {
  return (
    element.hasAttribute("hidden") ||
    element.hasAttribute("inert") ||
    element.getAttribute("aria-hidden") === "true"
  );
}

/** A shadow tree under a host with a negative tabindex is out of Tab order. */
function hostSkipsShadow(element: Element): boolean {
  return element.shadowRoot !== null && element.hasAttribute("tabindex") && (element as HTMLElement).tabIndex < 0;
}

function collectInDocumentOrder(container: Element | ShadowRoot, out: HTMLElement[]): void {
  for (const child of childrenOf(container)) {
    if (skipsSubtree(child)) {
      continue;
    }
    if (isTabbable(child)) {
      out.push(child);
    }
    if (child.shadowRoot && !hostSkipsShadow(child)) {
      collectInDocumentOrder(child.shadowRoot, out);
    }
    collectInDocumentOrder(child, out);
  }
}

/**
 * The tabbable elements inside a root, in document order, shadow trees included.
 *
 * Tabbable, not merely focusable: tabindex -1 is skipped (it is focusable
 * programmatically, which is what an overlay root and its items use), hidden,
 * inert, aria-hidden and disabled elements are skipped, a radio group is one
 * stop, and a native control's browser-imposed tabindex is respected.
 */
export function focusables(root: Element): HTMLElement[] {
  const found: HTMLElement[] = [];
  if (root.shadowRoot && !hostSkipsShadow(root)) {
    collectInDocumentOrder(root.shadowRoot, found);
  }
  collectInDocumentOrder(root, found);
  return found;
}

interface TabScopeEntry {
  readonly index: number;
  readonly stops: HTMLElement[];
}

function orderScope(scope: readonly TabScopeEntry[]): HTMLElement[] {
  return [
    ...scope.filter((entry) => entry.index > 0).sort((a, b) => a.index - b.index),
    ...scope.filter((entry) => entry.index <= 0),
  ].flatMap((entry) => entry.stops);
}

function walkTabScope(nodes: Iterable<Element>, scope: TabScopeEntry[]): void {
  for (const element of nodes) {
    if (skipsSubtree(element) || hostSkipsShadow(element)) {
      continue;
    }
    const index = element.hasAttribute("tabindex") ? (element as HTMLElement).tabIndex : 0;
    const own = !element.shadowRoot?.delegatesFocus && isTabbable(element) ? [element] : [];
    const slotted =
      typeof HTMLSlotElement !== "undefined" && element instanceof HTMLSlotElement
        ? element.assignedElements()
        : [];
    if (element.shadowRoot || slotted.length > 0) {
      // A shadow root or a slot is a scope of its own: its positive tabindex
      // values order only among themselves, inside the host's place.
      const inner: TabScopeEntry[] = [];
      walkTabScope(element.shadowRoot ? childrenOf(element.shadowRoot) : slotted, inner);
      scope.push({ index, stops: [...own, ...orderScope(inner)] });
    } else {
      scope.push({ index, stops: own });
      walkTabScope(childrenOf(element), scope);
    }
  }
}

/** The tabbable elements inside a root in the order Tab visits them. */
export function tabOrder(root: Element): HTMLElement[] {
  const top: TabScopeEntry[] = [];
  walkTabScope(root.shadowRoot && !hostSkipsShadow(root) ? childrenOf(root.shadowRoot) : childrenOf(root), top);
  return orderScope(top);
}

/**
 * The stops in the root's own tree that Tab visits before the rest: positive
 * tabindex values, lowest first. Ones inside a shadow root or slotted into a
 * custom element order only within it, so they keep their host's place.
 */
export function positiveTabStops(stops: readonly HTMLElement[], root: Element): HTMLElement[] {
  const tree = root.getRootNode();
  const slotted = (element: Element): boolean => {
    for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
      if (node.assignedSlot) {
        return true;
      }
    }
    return false;
  };
  return stops
    .filter((element) => element.tabIndex > 0 && element.getRootNode() === tree && !slotted(element))
    .sort((a, b) => a.tabIndex - b.tabIndex);
}

/** Whether `candidate` comes after `node` in document order and is not inside it. */
function follows(node: Node, candidate: Node): boolean {
  return (node.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && !node.contains(candidate);
}

/**
 * The first tabbable element after `node` in document order, skipping anything
 * inside `skip`, like the panel that is handing focus on.
 *
 * Document order, not Tab order: a positive tabindex further down the page is
 * not "the element after" anything, even though the browser would visit it first.
 */
export function nextTabbable(node: Node, skip?: Element): HTMLElement | undefined {
  const doc = node.ownerDocument ?? document;
  const body = doc.body;
  if (body === null) {
    return undefined;
  }
  return focusables(body).find(
    (element) => !element.contains(node) && !(skip?.contains(element) ?? false) && follows(node, element),
  );
}

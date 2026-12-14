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

function isNodeRendered(node: Element, view: Window | null): boolean {
  if (
    node.hasAttribute("hidden") ||
    node.hasAttribute("inert") ||
    node.getAttribute("aria-hidden") === "true"
  ) {
    return false;
  }
  const inlineStyle = (node as Partial<HTMLElement>).style;
  if (inlineStyle?.display === "none") {
    return false;
  }
  const style = view?.getComputedStyle(node);
  if (style !== undefined) {
    // display is not inherited, so every ancestor has to be checked; visibility
    // is inherited, but jsdom reports it the same way and one walk serves both.
    if (style.display === "none") {
      return false;
    }
    if (style.visibility === "hidden" || style.visibility === "collapse") {
      return false;
    }
  }
  return true;
}

function areAncestorsRendered(root: Element, view: Window | null): boolean {
  if (!root.isConnected) {
    return false;
  }
  let node: Element | null = root;
  while (node !== null) {
    if (!isNodeRendered(node, view)) {
      return false;
    }
    node = parentOrShadowHost(node);
  }
  return true;
}

export function isRendered(element: HTMLElement): boolean {
  return areAncestorsRendered(element, element.ownerDocument.defaultView);
  // The conventional `offsetParent !== null` test is deliberately absent: jsdom
  // never implements offsetParent, and a position:fixed element has a null
  // offsetParent in a real browser, so that test would hide exactly the content
  // overlays are made of. Computed style is what a stylesheet actually says.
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

function isTabbableSelf(element: Element): element is HTMLElement {
  if (
    !(element instanceof HTMLElement) ||
    !element.matches(FOCUSABLE_SELECTOR) ||
    element.tabIndex < 0 ||
    isDisabledForFocus(element)
  ) {
    return false;
  }
  if (element instanceof HTMLInputElement && element.type === "radio" && element.name !== "" && !element.checked) {
    return !radioGroup(element).some((radio) => radio.checked && takesTab(radio));
  }
  return true;
}

/** The focusable element a press on `node` would reach, including a child of a control. */
export function focusablePressTarget(node: Node | null): HTMLElement | undefined {
  const element = node instanceof Element ? node : node?.parentElement ?? null;
  const target = element?.closest(FOCUSABLE_SELECTOR);
  return target instanceof HTMLElement && !isDisabledForFocus(target) ? target : undefined;
}

/**
 * Whether Tab stops on the element. A radio group is one stop: its checked
 * radio, or every radio while the checked one cannot take focus (it is behind
 * a modal, say), which is what the browser does.
 */
export function isTabbable(element: Element): element is HTMLElement {
  return isTabbableSelf(element) && isRendered(element);
}

function childrenOf(container: Element | ShadowRoot): Element[] {
  const raw = container.children as unknown;
  if (raw !== undefined && raw !== null && typeof (raw as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function") {
    return Array.from(raw as Iterable<Element>);
  }
  return Array.from(container.childNodes).filter((node): node is Element => node.nodeType === 1);
}

/** A shadow tree under a host with a negative tabindex is out of Tab order. */
function hostSkipsShadow(element: Element): boolean {
  return element.shadowRoot !== null && element.hasAttribute("tabindex") && (element as HTMLElement).tabIndex < 0;
}

function collectInDocumentOrder(
  container: Element | ShadowRoot,
  view: Window | null,
  out: HTMLElement[],
): void {
  const children = childrenOf(container);
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i]!;
    const tabbable = isTabbableSelf(child);
    if (
      !tabbable &&
      typeof child.childElementCount === "number" &&
      child.childElementCount === 0 &&
      child.shadowRoot === null
    ) {
      continue;
    }
    if (!isNodeRendered(child, view)) {
      continue;
    }
    if (tabbable) {
      out.push(child);
    }
    if (child.shadowRoot && !hostSkipsShadow(child)) {
      collectInDocumentOrder(child.shadowRoot, view, out);
    }
    collectInDocumentOrder(child, view, out);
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
  const view = root.ownerDocument.defaultView;
  if (!areAncestorsRendered(root, view)) {
    return [];
  }
  const found: HTMLElement[] = [];
  if (root.shadowRoot && !hostSkipsShadow(root)) {
    collectInDocumentOrder(root.shadowRoot, view, found);
  }
  collectInDocumentOrder(root, view, found);
  return found;
}

interface TabScopeEntry {
  readonly index: number;
  readonly stops: HTMLElement[];
}

function orderScope(scope: readonly TabScopeEntry[]): HTMLElement[] {
  const positive: TabScopeEntry[] = [];
  const out: HTMLElement[] = [];
  for (let i = 0; i < scope.length; i += 1) {
    const entry = scope[i]!;
    if (entry.index > 0) {
      positive.push(entry);
    }
  }
  if (positive.length > 1) {
    positive.sort((a, b) => a.index - b.index);
  }
  for (let i = 0; i < positive.length; i += 1) {
    const stops = positive[i]!.stops;
    for (let j = 0; j < stops.length; j += 1) {
      out.push(stops[j]!);
    }
  }
  for (let i = 0; i < scope.length; i += 1) {
    const entry = scope[i]!;
    if (entry.index <= 0) {
      const stops = entry.stops;
      for (let j = 0; j < stops.length; j += 1) {
        out.push(stops[j]!);
      }
    }
  }
  return out;
}

function walkTabScope(
  nodes: Iterable<Element>,
  view: Window | null,
  scope: TabScopeEntry[],
): void {
  for (const element of nodes) {
    const shadow = element.shadowRoot;
    const isSlot = typeof HTMLSlotElement !== "undefined" && element instanceof HTMLSlotElement;
    const hasTabIndex = element.hasAttribute("tabindex");
    const index = hasTabIndex ? (element as HTMLElement).tabIndex : 0;
    if (shadow !== null && hasTabIndex && index < 0) {
      continue;
    }
    const selfStop = !shadow?.delegatesFocus && isTabbableSelf(element) ? element : undefined;
    if (
      selfStop === undefined &&
      !shadow &&
      !isSlot &&
      typeof element.childElementCount === "number" &&
      element.childElementCount === 0
    ) {
      continue;
    }
    if (!isNodeRendered(element, view)) {
      continue;
    }
    const slotted = isSlot ? element.assignedElements() : [];
    if (shadow || slotted.length > 0) {
      // A shadow root or a slot is a scope of its own: its positive tabindex
      // values order only among themselves, inside the host's place.
      const inner: TabScopeEntry[] = [];
      walkTabScope(shadow ? childrenOf(shadow) : slotted, view, inner);
      const stops = selfStop !== undefined ? [selfStop, ...orderScope(inner)] : orderScope(inner);
      if (stops.length > 0) {
        scope.push({ index, stops });
      }
    } else {
      if (selfStop !== undefined) {
        scope.push({ index, stops: [selfStop] });
      }
      walkTabScope(childrenOf(element), view, scope);
    }
  }
}

/** The tabbable elements inside a root in the order Tab visits them. */
export function tabOrder(root: Element): HTMLElement[] {
  const view = root.ownerDocument.defaultView;
  if (!areAncestorsRendered(root, view)) {
    return [];
  }
  const top: TabScopeEntry[] = [];
  walkTabScope(
    root.shadowRoot && !hostSkipsShadow(root) ? childrenOf(root.shadowRoot) : childrenOf(root),
    view,
    top,
  );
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

// The part of the kit an agent operates.
//
// A model that has to use a UI cannot see it. It gets text: a description of what
// is on screen (roles, names, state, value, focus) and a way to do the one thing a
// user would do next (press, type, click, focus). Both are built on the same two
// facts a screen reader uses — the accessible role and name — which is why those
// live in `a11y.ts` and not in the test toolkit.
//
// Three decisions:
//
// 1. **Refs are handles, not selectors.** A snapshot returns a `ref` per node, and
//    `act` takes it back. A selector would make the agent write CSS (a language it
//    is bad at and the component never promised); a path like "3rd child of the
//    second dialog" would break the moment a row is inserted. The ref registry is
//    pruned on every snapshot, so a ref to a removed node answers "unknown ref"
//    instead of acting on a detached element.
// 2. **Acting goes through the events a user produces.** `click`, `keydown`,
//    `input`, `focus` — dispatched on the element, so the component's own machine
//    decides what happens. There is no second implementation of "what pressing
//    means", and therefore nothing to keep in sync with the keyboard path.
// 3. **The snapshot is of what is exposed.** `hidden`, `inert` and
//    `aria-hidden="true"` subtrees are left out, which is the same filter a screen
//    reader applies: an agent that could act on a closed dialog would be told about
//    a UI no user has.
//
// What this is not: a page crawler. It describes the kit's own semantics (roles,
// ARIA state, form values, focus) plus the text between them, not every div.

import { accessibleName, accessibleRole } from "./a11y";
import { flush } from "./signal";

/**
 * What a live kit component tells the agent about itself: which component it is
 * and which api methods it offers right now.
 *
 * The element is the key because the DOM is what the snapshot walks — a registry
 * keyed by instance would need a second lookup, and the two would have to agree
 * about which element belongs to which instance. A `WeakMap` because an element
 * that leaves the document should not keep its metadata alive.
 */
export interface AgentComponentInfo {
  /** The component's definition name, like "button". */
  readonly component: string;
  /** Its imperative api; the function-valued keys become `actions`. */
  readonly api: Record<string, unknown>;
}

const components = new WeakMap<Element, AgentComponentInfo>();

/** Called by the runtime when an instance is created. */
export function registerAgentComponent(element: Element, info: AgentComponentInfo): void {
  components.set(element, info);
}

/** Called by the runtime when an instance is disposed. */
export function unregisterAgentComponent(element: Element): void {
  components.delete(element);
}

/** ARIA state an agent reads before deciding what to do. */
export interface AgentStates {
  readonly expanded?: boolean;
  readonly selected?: boolean;
  readonly checked?: boolean | "mixed";
  readonly pressed?: boolean | "mixed";
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly invalid?: boolean;
  readonly current?: string;
  readonly level?: number;
  readonly valueNow?: number;
  readonly valueMin?: number;
  readonly valueMax?: number;
  readonly valueText?: string;
}

/** One node of the described UI. */
export interface AgentNode {
  /** The handle `act` takes. Stable while the element is in the document. */
  readonly ref: string;
  readonly role: string;
  readonly name: string;
  /** The element's own text when it has no described descendants (a label, a
   * paragraph, a cell). Omitted when the children say it. */
  readonly text?: string;
  /** A form field's current value, or a slider's `aria-valuenow` as text. A field
   * marked `data-agent-secret` reads `"[redacted]"`. */
  readonly value?: string;
  readonly states?: AgentStates;
  /** The kit component behind this element, and the api methods it offers now.
   * Absent for a node a host wrote itself. */
  readonly component?: string;
  readonly actions?: readonly string[];
  /** What `data-agent-confirm` says this action does. A step on a node with this
   * is refused until the caller passes `confirmed: true`, which is how a person
   * stays in the loop for a destructive change. */
  readonly confirm?: string;
  readonly children?: readonly AgentNode[];
}

/** What is on screen, and what has focus. */
export interface AgentSnapshot {
  /** The scope's own role (the element's, or "document"). */
  readonly role: string;
  /** The described tree under the scope. */
  readonly tree: AgentNode;
  /** The focused element's ref, when focus is inside the scope. */
  readonly focus: string | null;
  /** One line per described node, for a model that wants text rather than a tree. */
  readonly outline: readonly string[];
}

/**
 * One thing to do.
 *
 * A node is named by `ref` (from a snapshot) or by `target` (its accessible name
 * or its component name, like `"Region"` or `"slider"`), because a model that
 * already knows what it wants to touch should not have to fetch a snapshot first —
 * and a wrong guess is answered with the names that exist, not with silence.
 */
interface AgentTarget {
  readonly ref?: string;
  readonly target?: string;
  /** Set for a node whose `confirm` says a person must approve it. */
  readonly confirmed?: boolean;
}

export type AgentAction = AgentTarget &
  (
    | { readonly kind: "click" }
    | { readonly kind: "focus" }
    | { readonly kind: "press"; readonly key: string }
    | { readonly kind: "type"; readonly text: string }
  );

/** What an action did, or why it did nothing. */
export interface AgentResult {
  readonly ok: boolean;
  /** Present when `ok` is false: "unknown-ref", "unknown-target", "ambiguous-target",
   * "disabled", "not-a-field", "read-only", "confirmation-required", "nothing-focused". */
  readonly reason?: string;
  /** What the target's `data-agent-confirm` said, for a confirmation the caller
   * has to put in front of a person. */
  readonly confirm?: string;
  /** The value the action left behind, when it wrote one. */
  readonly value?: string;
  /** The ref the action ran against, so a caller can snapshot or act on it again. */
  readonly ref?: string;
}

/** What `query` answers: described nodes, without the rest of the page. */
export interface AgentQuery {
  /** Matches a node's name, component or text, by whole words where it can. */
  readonly text?: string;
  /** Keeps one component kind, like "select". */
  readonly kind?: string;
  /** Narrows to the descendants of one node, named by ref or by words. */
  readonly within?: string;
  /** Most nodes to return. Defaults to 20. */
  readonly limit?: number;
}

/** Roles worth describing. Anything else is walked through, so a `<div>` full of
 * buttons still yields buttons and a `<section>` yields its heading. */
const DESCRIBED_ROLES = new Set([
  "alert",
  "alertdialog",
  "article",
  "banner",
  "button",
  "cell",
  "checkbox",
  "columnheader",
  "combobox",
  "complementary",
  "contentinfo",
  "dialog",
  "form",
  "grid",
  "gridcell",
  "group",
  "heading",
  "img",
  "link",
  "list",
  "listbox",
  "listitem",
  "main",
  "menu",
  "menubar",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "meter",
  "navigation",
  "option",
  "paragraph",
  "progressbar",
  "radio",
  "region",
  "row",
  "rowgroup",
  "rowheader",
  "scrollbar",
  "searchbox",
  "separator",
  "slider",
  "spinbutton",
  "status",
  "switch",
  "tab",
  "table",
  "tablist",
  "tabpanel",
  "textbox",
  "tree",
  "treegrid",
  "treeitem",
]);

/** Elements that never describe anything, whatever their role says. */
const SKIPPED_TAGS = new Set(["script", "style", "template", "noscript", "head"]);

const FIELD_ROLES = new Set(["combobox", "searchbox", "spinbutton", "textbox"]);

/** ref -> element, pruned on every snapshot, with the reverse index for lookups. */
const registry = new Map<string, Element>();
const refs = new WeakMap<Element, string>();
let sequence = 0;

function refFor(element: Element): string {
  const known = refs.get(element);
  if (known !== undefined && registry.get(known) === element) {
    return known;
  }
  sequence += 1;
  const ref = "n" + String(sequence);
  registry.set(ref, element);
  refs.set(element, ref);
  return ref;
}

/** Drops refs to nodes that left the document, and refs inside a scope that was
 * replaced. Called once per snapshot, not per node. */
function prune(scope: ParentNode): void {
  for (const [ref, element] of registry) {
    if (!element.isConnected || !scope.contains(element)) {
      registry.delete(ref);
      refs.delete(element);
    }
  }
}

/** Whether an element is exposed to assistive technology. */
function isExposed(element: Element): boolean {
  let current: Element | null = element;
  while (current !== null) {
    if (current.hasAttribute("hidden") || current.hasAttribute("inert")) {
      return false;
    }
    if (current.getAttribute("aria-hidden") === "true") {
      return false;
    }
    current = current.parentElement;
  }
  return true;
}

/** Applies `data-agent-*` policy, nearest first: a mark on the component wins over
 * the mark on a card that contains it. */
function policyFor(element: Element, attribute: string): { element: Element; value: string } | undefined {
  const found = element.closest("[" + attribute + "]");
  if (found === null) {
    return undefined;
  }
  const value = found.getAttribute(attribute) ?? "";
  return { element: found, value };
}

function isOffLimitsForAgent(element: Element): boolean {
  return element.closest("[data-agent-ignore]") !== null;
}

function asBoolean(value: string | null): boolean | undefined {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return undefined;
}

function asMixed(value: string | null): boolean | "mixed" | undefined {
  if (value === "mixed") {
    return "mixed";
  }
  return asBoolean(value);
}

function asNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === "") {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function statesOf(element: Element): AgentStates | undefined {
  const states: {
    -readonly [K in keyof AgentStates]: AgentStates[K];
  } = {};
  const expanded = asBoolean(element.getAttribute("aria-expanded"));
  if (expanded !== undefined) {
    states.expanded = expanded;
  }
  const selected = asBoolean(element.getAttribute("aria-selected"));
  if (selected !== undefined) {
    states.selected = selected;
  }
  const checked = asMixed(element.getAttribute("aria-checked"));
  if (checked !== undefined) {
    states.checked = checked;
  } else if (element instanceof HTMLInputElement && (element.type === "checkbox" || element.type === "radio")) {
    // A native box reports its state through the property, not through ARIA;
    // `indeterminate` is a third state that has no attribute at all.
    states.checked = element.indeterminate ? "mixed" : element.checked;
  }
  const pressed = asMixed(element.getAttribute("aria-pressed"));
  if (pressed !== undefined) {
    states.pressed = pressed;
  }
  const disabled =
    element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true";
  if (disabled) {
    states.disabled = true;
  }
  if (element.getAttribute("aria-busy") === "true") {
    states.busy = true;
  }
  if (element.getAttribute("aria-invalid") === "true") {
    states.invalid = true;
  }
  const current = element.getAttribute("aria-current");
  if (current !== null && current !== "false") {
    states.current = current === "true" ? "true" : current;
  }
  const level = asNumber(element.getAttribute("aria-level")) ?? headingLevel(element);
  if (level !== undefined) {
    states.level = level;
  }
  const valueNow = asNumber(element.getAttribute("aria-valuenow"));
  if (valueNow !== undefined) {
    states.valueNow = valueNow;
  }
  const valueMin = asNumber(element.getAttribute("aria-valuemin"));
  if (valueMin !== undefined) {
    states.valueMin = valueMin;
  }
  const valueMax = asNumber(element.getAttribute("aria-valuemax"));
  if (valueMax !== undefined) {
    states.valueMax = valueMax;
  }
  const valueText = element.getAttribute("aria-valuetext");
  if (valueText !== null && valueText !== "") {
    states.valueText = valueText;
  }
  return Object.keys(states).length === 0 ? undefined : states;
}

/** A heading's level, from its tag. `undefined` for everything else: a level of 0
 * on every node would be noise in the snapshot. */
function headingLevel(element: Element): number | undefined {
  const match = /^h([1-6])$/u.exec(element.tagName.toLowerCase());
  return match === null ? undefined : Number(match[1]);
}

/** A form field's value: the DOM property when there is one, the ARIA value
 * otherwise. A password is never described — an agent does not need it, and
 * printing it into a transcript is how a credential leaks. */
function valueOf(element: Element, role: string, states: AgentStates | undefined): string | undefined {
  const type = (element.getAttribute("type") ?? "").toLowerCase();
  const readable = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
  if (readable && role !== "checkbox" && role !== "radio" && type !== "password") {
    return (element as HTMLInputElement | HTMLTextAreaElement).value;
  }
  if (element instanceof HTMLSelectElement) {
    return element.value;
  }
  if (states?.valueText !== undefined) {
    return states.valueText;
  }
  return states?.valueNow === undefined ? undefined : String(states.valueNow);
}

interface Walk {
  readonly node: AgentNode;
}

/**
 * Describes one element and its exposed subtree.
 *
 * Returns null when the element describes nothing: a `<div>` wrapper with no role
 * is walked through, not reported, which is what keeps the tree an outline of the
 * UI instead of an outline of the DOM.
 */
function describeElement(element: Element): AgentNode | null {
  const role = accessibleRole(element);
  const described = role !== undefined && DESCRIBED_ROLES.has(role);
  const children: AgentNode[] = [];
  for (const child of element.children) {
    const tag = child.tagName.toLowerCase();
    if (SKIPPED_TAGS.has(tag) || !isExposed(child) || isOffLimitsForAgent(child)) {
      continue;
    }
    const describedChild = describeElement(child);
    if (describedChild !== null) {
      children.push(describedChild);
    }
  }
  if (!described) {
    // Not described itself: it only exists in the snapshot through its children.
    // A node with exactly one child is reported as that child, so a wrapper does
    // not add a level of nesting a model has to learn.
    if (children.length === 1) {
      return children[0] ?? null;
    }
    if (children.length === 0) {
      return null;
    }
    // Several described children: keep them together under the parent's role,
    // which for a plain container is "group".
    const name = accessibleName(element);
    return {
      ref: refFor(element),
      role: role ?? "group",
      name,
      children,
    };
  }
  const name = accessibleName(element);
  const states = statesOf(element);
  const secret = policyFor(element, "data-agent-secret");
  const rawValue = valueOf(element, role, states);
  const value = rawValue === undefined ? undefined : secret === undefined ? rawValue : "[redacted]";
  const info = components.get(element);
  const actions = info === undefined
    ? undefined
    : Object.keys(info.api).filter((key) => typeof info.api[key] === "function").sort();
  const confirm = policyFor(element, "data-agent-confirm")?.value;
  const text =
    children.length === 0
      ? // A leaf: its text is its content (a cell, a paragraph, a static label).
        (element.textContent ?? "").replace(/\s+/gu, " ").trim()
      : undefined;
  const node: AgentNode = {
    ref: refFor(element),
    role,
    name,
    ...(value === undefined ? {} : { value }),
    ...(states === undefined ? {} : { states }),
    ...(info === undefined ? {} : { component: info.component }),
    ...(actions === undefined || actions.length === 0 ? {} : { actions }),
    ...(confirm === undefined || confirm === "" ? {} : { confirm }),
    ...(text === undefined || text === "" || text === name ? {} : { text }),
    ...(children.length === 0 ? {} : { children }),
  };
  return node;
}

function outlineOf(node: AgentNode, depth = 0): string[] {
  const states = node.states;
  const parts: string[] = [
    `${"  ".repeat(depth)}${node.role} "${node.name}"${node.component === undefined ? "" : ` [${node.component}]`}`,
  ];
  if (node.value !== undefined) {
    parts.push(`value="${node.value}"`);
  }
  if (states?.expanded !== undefined) {
    parts.push(states.expanded ? "expanded" : "collapsed");
  }
  if (states?.selected === true) {
    parts.push("selected");
  }
  if (states?.checked !== undefined) {
    parts.push(`checked=${states.checked === "mixed" ? "mixed" : String(states.checked)}`);
  }
  if (states?.pressed !== undefined) {
    parts.push(`pressed=${String(states.pressed)}`);
  }
  if (states?.disabled === true) {
    parts.push("disabled");
  }
  if (states?.busy === true) {
    parts.push("busy");
  }
  if (states?.level !== undefined && node.role === "heading") {
    parts.push(`level=${String(states.level)}`);
  }
  if (node.confirm !== undefined) {
    parts.push(`confirm="${node.confirm}"`);
  }
  if (node.actions !== undefined) {
    parts.push(`actions=${node.actions.join(",")}`);
  }
  const lines = [parts.join(" ")];
  for (const child of node.children ?? []) {
    lines.push(...outlineOf(child, depth + 1));
  }
  return lines;
}

/**
 * Describes what is on screen inside `scope`.
 *
 * The scope is usually `document.body`, or the element a host mounted the kit
 * into. Portalled parts (a dialog panel, a tooltip) are children of the layer root,
 * so a snapshot of the body sees them; a snapshot of one component's root does not,
 * which is the honest answer for "what is inside this component".
 */
export function snapshot(scope: Element | Document = document.body): AgentSnapshot {
  prune(scope);
  const rootElement =
    scope instanceof Document ? (scope.body ?? scope.documentElement) : scope;
  const tree = describeElement(rootElement) ?? {
    ref: refFor(rootElement),
    role: "document",
    name: "",
  };
  const active = scope instanceof Document ? scope.activeElement : (scope.ownerDocument?.activeElement ?? null);
  let focus: string | null = null;
  if (active instanceof Element && (scope instanceof Document || scope.contains(active))) {
    // Report the closest described ancestor: focus may sit on an input inside a
    // described field wrapper.
    let current: Element | null = active;
    while (current !== null) {
      const ref = refs.get(current);
      if (ref !== undefined && registry.get(ref) === current) {
        focus = ref;
        break;
      }
      current = current.parentElement;
    }
  }
  return {
    role: tree.role,
    tree,
    focus,
    outline: outlineOf(tree),
  };
}

/** The element a ref names, when it is still in the document. */
function resolve(ref: string): Element | undefined {
  const element = registry.get(ref);
  if (element === undefined || !element.isConnected) {
    return undefined;
  }
  return element;
}

function isDisabled(element: Element): boolean {
  return element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true";
}

function fire(element: Element, event: Event): void {
  element.dispatchEvent(event);
  flush();
}

/** Every described node in a tree, depth first. */
function nodesIn(node: AgentNode): AgentNode[] {
  const found: AgentNode[] = [node];
  for (const child of node.children ?? []) {
    found.push(...nodesIn(child));
  }
  return found;
}

function matchesWords(value: string, text: string): boolean {
  const haystack = value.toLowerCase();
  const needle = text.trim().toLowerCase();
  if (needle === "") {
    return false;
  }
  // Whole words where the words are words: "Save" must not match "Saved items" by
  // accident, but an email or a punctuation-heavy label still matches exactly.
  if (/^[a-z0-9 _-]+$/u.test(needle)) {
    return haystack.split(/[^a-z0-9]+/u).includes(needle) || haystack === needle;
  }
  return haystack.includes(needle);
}

/**
 * Finds described nodes without listing the whole page.
 *
 * A model that knows the words of its task ("the Region select", "Remove") can go
 * straight to an action; this is how it checks what it is about to touch. It never
 * opens anything: that is `act`'s job.
 */
export function query(options: AgentQuery = {}): AgentNode[] {
  const view = snapshot();
  const limit = options.limit ?? 20;
  let candidates = nodesIn(view.tree);
  if (options.within !== undefined) {
    const within = findNode(view.tree, options.within);
    candidates = within === undefined ? [] : nodesIn(within).slice(1);
  }
  return candidates
    .filter((node) => {
      if (node.ref === view.tree.ref && options.within === undefined && options.text === undefined) {
        return false;
      }
      if (options.kind !== undefined && node.component !== options.kind && node.role !== options.kind) {
        return false;
      }
      if (options.text !== undefined) {
        const surfaces = [node.name, node.component ?? "", node.text ?? ""];
        if (!surfaces.some((surface) => matchesWords(surface, options.text ?? ""))) {
          return false;
        }
      }
      return true;
    })
    .slice(0, limit);
}

/** Resolves a ref or words to one described node, preferring an exact name. */
function findNode(tree: AgentNode, target: string): AgentNode | undefined {
  const all = nodesIn(tree);
  const exact = all.filter(
    (node) => node.name.toLowerCase() === target.trim().toLowerCase(),
  );
  if (exact.length === 1) {
    return exact[0];
  }
  const byComponent = all.filter(
    (node) => node.component !== undefined && node.component.toLowerCase() === target.trim().toLowerCase(),
  );
  if (byComponent.length === 1) {
    return byComponent[0];
  }
  const loose = all.filter((node) =>
    [node.name, node.component ?? "", node.text ?? ""].some((surface) =>
      matchesWords(surface, target),
    ),
  );
  return loose.length === 1 ? loose[0] : undefined;
}

/** The element to act on: a ref, or the node the words name. */
function resolveActionTarget(action: AgentTarget): { element: Element } | { reason: string } {
  if (action.ref !== undefined) {
    const element = resolve(action.ref);
    return element === undefined ? { reason: "unknown-ref" } : { element };
  }
  if (action.target === undefined) {
    return { reason: "unknown-ref" };
  }
  const node = findNode(snapshot().tree, action.target);
  if (node === undefined) {
    return { reason: "unknown-target" };
  }
  const element = resolve(node.ref);
  return element === undefined ? { reason: "unknown-ref" } : { element };
}

/**
 * Does the one thing a user would do next, or a list of them in order.
 *
 * Every action dispatches the event the component already listens for and then
 * flushes the render, so the caller can snapshot again and see the result. A
 * refused action says why (`unknown-target`, `disabled`, `confirmation-required`,
 * …) instead of silently doing nothing. A batch stops at the first refusal and
 * says which step it was.
 */
export function act(action: AgentAction | readonly AgentAction[]): AgentResult | AgentResult[] {
  if (Array.isArray(action)) {
    const results: AgentResult[] = [];
    for (const step of action) {
      const result = actOne(step);
      results.push(result);
      if (!result.ok) {
        return results;
      }
    }
    return results;
  }
  return actOne(action as AgentAction);
}

function actOne(action: AgentAction): AgentResult {
  if (action.kind === "press" && action.ref === undefined && action.target === undefined) {
    // Press without a target goes to whatever has focus, like a real keystroke.
    const active = document.activeElement;
    if (
      !(active instanceof Element) ||
      active === document.body ||
      active === document.documentElement
    ) {
      return { ok: false, reason: "nothing-focused" };
    }
    return pressOn(active, action.key);
  }
  const found = resolveActionTarget(action);
  if (!("element" in found)) {
    return { ok: false, reason: found.reason };
  }
  const element = found.element;
  const ref = refs.get(element);
  // A person stays in the loop for a destructive change: the mark on the node says
  // what it does, and the caller has to pass `confirmed` on purpose.
  const confirm = policyFor(element, "data-agent-confirm")?.value;
  if (confirm !== undefined && confirm !== "" && action.confirmed !== true) {
    return { ok: false, reason: "confirmation-required", confirm, ...(ref === undefined ? {} : { ref }) };
  }
  if (isDisabled(element)) {
    return { ok: false, reason: "disabled", ...(ref === undefined ? {} : { ref }) };
  }

  const withRef = (result: AgentResult): AgentResult =>
    ref === undefined ? result : { ...result, ref };

  switch (action.kind) {
    case "click": {
      if (element instanceof HTMLElement) {
        element.click();
      } else {
        fire(element, new MouseEvent("click", { bubbles: true, cancelable: true }));
      }
      flush();
      return withRef({ ok: true });
    }
    case "focus": {
      if (!(element instanceof HTMLElement)) {
        return withRef({ ok: false, reason: "not-focusable" });
      }
      element.focus();
      flush();
      return withRef({ ok: true });
    }
    case "press": {
      return withRef(pressOn(element, action.key));
    }
    case "type": {
      if (
        !(element instanceof HTMLInputElement) &&
        !(element instanceof HTMLTextAreaElement) &&
        !element.hasAttribute("contenteditable")
      ) {
        return withRef({ ok: false, reason: "not-a-field" });
      }
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        if (element.readOnly) {
          return withRef({ ok: false, reason: "read-only" });
        }
        // The native setter, so a framework's own value tracking is not bypassed
        // by an own property that shadows the prototype accessor.
        const prototype =
          element instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
        setter?.call(element, action.text);
      } else {
        element.textContent = action.text;
      }
      if (element instanceof HTMLElement) {
        element.focus();
      }
      fire(element, new Event("input", { bubbles: true }));
      fire(element, new Event("change", { bubbles: true }));
      return withRef({ ok: true, value: action.text });
    }
    default: {
      return withRef({ ok: false, reason: "unknown-action" });
    }
  }
}

/** The tools this surface offers a model, as JSON Schema — the shape model APIs
 * and WebMCP take. `snapshot` and `query` read; `act` changes. */
export const agentTools = [
  {
    name: "snapshot",
    description:
      "Describes what is on screen: role, accessible name, ARIA state, a field's value, focus, and an `outline` when text is easier than the tree. Nodes carry `component` and `actions` for kit components, and `confirm` when a person must approve a change. Hidden, inert and aria-hidden subtrees are left out.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "query",
    description:
      "Finds nodes without listing the page. `text` matches a name, component or text by whole words; `kind` keeps one component such as select; `within` narrows to a node named by ref or words. Read-only: it never opens anything.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        kind: { type: "string" },
        within: { type: "string" },
        limit: { type: "number" },
      },
    },
  },
  {
    name: "act",
    description:
      "Does one thing, or a list of them in order. A step names its node by `ref` from a snapshot or by `target` (its name or component), and asks for `click`, `focus`, `press` with a `key`, or `type` with `text`. Stops at the first refusal and says why; a step on a node with `confirm` needs `confirmed: true`, which means a person approved it.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["click", "focus", "press", "type"] },
        ref: { type: "string" },
        target: { type: "string" },
        key: { type: "string" },
        text: { type: "string" },
        confirmed: { type: "boolean" },
        steps: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["click", "focus", "press", "type"] },
              ref: { type: "string" },
              target: { type: "string" },
              key: { type: "string" },
              text: { type: "string" },
              confirmed: { type: "boolean" },
            },
            required: ["kind"],
          },
        },
      },
      required: ["kind"],
    },
  },
] as const;

function pressOn(element: Element, key: string): AgentResult {
  if (isDisabled(element)) {
    return { ok: false, reason: "disabled" };
  }
  if (element instanceof HTMLElement && element.ownerDocument.activeElement !== element) {
    element.focus();
  }
  fire(element, new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  // keyup is dispatched even when the key was claimed: a component that listens
  // for it (a gesture end, a "released" state) would otherwise never see it.
  fire(element, new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true }));
  return { ok: true };
}

/** Forgets every ref. A host calls this when it tears a page down; refs are also
 * pruned on each snapshot, so this is only needed to release the registry. */
export function resetAgentRefs(): void {
  registry.clear();
}

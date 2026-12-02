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
//
// @stable — follows semver.

import { accessibleName, accessibleRole } from "./a11y";
import { trackInputModality } from "./foundation/focus";
import type { InputModality, InputModalityTracker } from "./foundation/focus";
import {
  attachAgentRuntime,
  getRegisteredAgentComponent,
  isRegisteredAgentElement,
  notifyAgentCommit,
  registerAgentComponent,
  registerAgentElement,
  unregisterAgentComponent,
  unregisterAgentElement,
  type AgentComponentInfo,
  type AgentContract,
} from "./kernel/agent-hooks";
import { flush, type Cleanup } from "./signal";

export type { AgentComponentInfo, AgentContract };
export {
  notifyAgentCommit,
  registerAgentComponent,
  registerAgentElement,
  unregisterAgentComponent,
  unregisterAgentElement,
};

const commitListeners = new Set<(root: Element) => void>();

function dispatchCommitListeners(root: Element): void {
  if (commitListeners.size === 0) {
    return;
  }
  for (const listener of commitListeners) {
    listener(root);
  }
}

/** One component that left the page, as it was when it did. */
interface OffPageRecord {
  readonly sequence: number;
  readonly component: string;
  readonly role: string;
  readonly name: string;
  readonly value?: string;
  readonly states?: AgentStates;
}

/** Remembered components, oldest first, bounded: a page that mounts and unmounts a
 * list row per keystroke must not grow this without limit. */
const offPageRecords: OffPageRecord[] = [];
const MAX_OFF_PAGE = 20;
let offPageSequence = 0;
/** Whether anything has asked the agent for a view of the page yet. Recording what
 * a component held costs a name and a state read on every teardown, and a host that
 * never uses the agent should not pay for it. */
let agentUsed = false;

function recordOffPageComponent(element: Element, info: AgentComponentInfo): void {
  if (!agentUsed) {
    return;
  }
  // A component's root is often a wrapper with no role (an input's box, a
  // checkbox's label): the thing worth remembering is the first element inside it
  // that the snapshot would have described.
  const described = describedRoot(element);
  if (described === undefined) {
    return;
  }
  const role = accessibleRole(described);
  const name = accessibleName(described);
  if (role === undefined || name === "" || !DESCRIBED_ROLES.has(role)) {
    return;
  }
  const states = statesOf(described);
  const secret = policyFor(described, "data-agent-secret") !== undefined || info.secret === true;
  const rawValue = valueOf(described, role, states, info);
  offPageSequence += 1;
  offPageRecords.push({
    sequence: offPageSequence,
    component: info.component,
    role,
    name,
    ...(rawValue === undefined ? {} : { value: secret ? "[redacted]" : rawValue }),
    ...(states === undefined ? {} : { states }),
  });
  if (offPageRecords.length > MAX_OFF_PAGE) {
    offPageRecords.shift();
  }
}

attachAgentRuntime({
  onUnregisterComponent: recordOffPageComponent,
  onCommit: dispatchCommitListeners,
});

/** The element of a component that a snapshot would describe: itself when it has a
 * described role, else the first descendant that does. */
function describedRoot(element: Element): Element | undefined {
  const own = accessibleRole(element);
  if (own !== undefined && DESCRIBED_ROLES.has(own)) {
    return element;
  }
  for (const candidate of [element, ...element.querySelectorAll("*")]) {
    const role = accessibleRole(candidate);
    if (role !== undefined && DESCRIBED_ROLES.has(role) && isExposed(candidate)) {
      return candidate;
    }
  }
  return undefined;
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
  /** The item-role descendants (`option`, `menuitem`, `radio`, `tab`, `row`, …),
   * flat and in document order, so a composite widget's choices are one list
   * instead of a subtree walk. Capped at 50. */
  readonly items?: readonly { readonly ref: string; readonly name: string }[];
  /** The `button` descendants, flat like `items`, for the actions inside a
   * dialog or card. Capped at 50. */
  readonly buttons?: readonly { readonly ref: string; readonly name: string }[];
  /** True when something inside this node is `aria-busy`: the node itself busy
   * already reads through `states.busy`, so this is the descendant signal. */
  readonly pending?: boolean;
  /** The first `role=alert` text inside this node, or what its
   * `aria-errormessage` points at — why the widget is refusing, in one string. */
  readonly error?: string;
  /** The nearest row-like ancestor's text (`row`, `listitem`, `option`, …), so a
   * control inside a member's row says whose row it is. */
  readonly row?: string;
  /** What `data-agent-confirm` says this action does. A step on a node with this
   * is refused until the caller passes `confirmed: true`, which is how a person
   * stays in the loop for a destructive change. */
  readonly confirm?: string;
  /** True for a component that left the page: the state it had when it went. It is
   * memory, not a handle — acting on it answers `off-page`. */
  readonly offPage?: boolean;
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
    /**
     * Calls one of the component's own api methods — the verb in its `actions`
     * list — with `args`. The escape hatch for what a gesture cannot express in one
     * step (setting a value outright, opening a panel): still the component's own
     * code, never a second implementation of it.
     */
    | { readonly kind: "invoke"; readonly action: string; readonly args?: readonly unknown[] }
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
  /** What the action actually changed. Empty when it changed nothing visible. */
  readonly changes?: readonly AgentChange[];
}

/**
 * One thing an action changed, as the state it left behind.
 *
 * A model that just acted should not have to snapshot to find out what happened,
 * and a host that logged the action should be able to say what it did. The list is
 * short on purpose: only state a person could see change — a value, a checked box,
 * an expanded panel, a selection, focus, and nodes that came or went.
 */
export interface AgentChange {
  readonly ref: string;
  readonly role: string;
  readonly name: string;
  readonly component?: string;
  readonly change:
    | "value"
    | "checked"
    | "selected"
    | "expanded"
    | "pressed"
    | "disabled"
    | "focus"
    | "added"
    | "removed";
  readonly from?: string | boolean;
  readonly to?: string | boolean;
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
  "radiogroup",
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
  "toolbar",
  "tooltip",
  "tree",
  "treegrid",
  "treeitem",
]);

/** Elements that never describe anything, whatever their role says. */
const SKIPPED_TAGS = new Set(["script", "style", "template", "noscript", "head"]);


/** Roles whose descendants a snapshot flattens into `items`. */
const ITEM_ROLES = new Set([
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "row",
  "tab",
  "treeitem",
]);
const BUTTON_ROLES = new Set(["button"]);
/** Roles that make their text a `row` for everything inside them. */
const ROW_ROLES = new Set([
  "cell",
  "gridcell",
  "listitem",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "row",
  "tab",
  "treeitem",
]);
const MAX_ITEM_REFS = 50;
const MAX_TEXT = 200;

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

/** Drops refs to nodes that left the document. Called once per snapshot, not per node. */
function prune(_scope: ParentNode): void {
  for (const [ref, element] of registry) {
    if (!element.isConnected) {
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

/** The component that owns an element: the element itself, or the nearest ancestor
 * the runtime registered. A component's root is often a wrapper, and the described
 * node is a role-bearing child of it (a tablist inside a div), so without the walk
 * a model would see a role with no component behind it. */
function componentInfoFor(element: Element): AgentComponentInfo | undefined {
  let current: Element | null = element;
  while (current !== null) {
    const info = getRegisteredAgentComponent(current);
    if (info !== undefined) {
      return info;
    }
    current = current.parentElement;
  }
  return undefined;
}

function isOffLimitsForAgent(element: Element): boolean {
  return element.closest("[data-agent-ignore], [data-agent-hidden]") !== null;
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
function valueOf(
  element: Element,
  role: string,
  states: AgentStates | undefined,
  info?: AgentComponentInfo,
): string | undefined {
  const type = (element.getAttribute("type") ?? "").toLowerCase();
  const contractValue = type === "password" ? undefined : info?.agent?.state();
  if (contractValue !== undefined) {
    return contractValue;
  }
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
  if (states?.valueNow !== undefined) {
    return String(states.valueNow);
  }
  return undefined;
}


/**
 * Describes one element and its exposed subtree.
 *
 * Returns null when the element describes nothing: a `<div>` wrapper with no role
 * is walked through, not reported, which is what keeps the tree an outline of the
 * UI instead of an outline of the DOM.
 */
interface Described {
  readonly node: AgentNode;
  /** `aria-busy` anywhere in this subtree, this element included. */
  readonly busy: boolean;
  /** Item-role descendants, capped — what `items` reports. */
  readonly items: readonly { readonly ref: string; readonly name: string }[];
  readonly buttons: readonly { readonly ref: string; readonly name: string }[];
  /** The first alert text anywhere below, capped. */
  readonly alert?: string;
  /** The row text this element's children inherit. */
  readonly rowText?: string;
}

const clipped = (text: string | null | undefined): string | undefined => {
  const trimmed = (text ?? "").replace(/\s+/gu, " ").trim();
  return trimmed === "" ? undefined : trimmed.slice(0, MAX_TEXT);
};

/** The error an element advertises: its `aria-errormessage` target first, then
 * whatever alert text its subtree carries (rolled up in `Described.alert`). */
function errorTextOf(element: Element): string | undefined {
  const ids = element.getAttribute("aria-errormessage");
  if (ids !== null) {
    for (const id of ids.split(/\s+/u)) {
      const target = element.ownerDocument?.getElementById(id);
      const text = clipped(target?.textContent);
      if (text !== undefined) {
        return text;
      }
    }
  }
  return undefined;
}

function describeElement(element: Element, rowText?: string): Described | null {
  const role = accessibleRole(element);
  const described = role !== undefined && DESCRIBED_ROLES.has(role);
  const selfRow =
    role !== undefined && ROW_ROLES.has(role) ? clipped(element.textContent) : rowText;
  const children: AgentNode[] = [];
  const parts: Described[] = [];
  for (const child of element.children) {
    const tag = child.tagName.toLowerCase();
    if (SKIPPED_TAGS.has(tag) || !isExposed(child) || isOffLimitsForAgent(child)) {
      continue;
    }
    const describedChild = describeElement(child, selfRow);
    if (describedChild !== null) {
      parts.push(describedChild);
      children.push(describedChild.node);
    }
  }

  const selfBusy = element.getAttribute("aria-busy") === "true";
  const busy = selfBusy || parts.some((part) => part.busy);
  const descendantBusy = parts.some((part) => part.busy);
  const items = parts.flatMap((part) => [
    ...(ITEM_ROLES.has(part.node.role)
      ? [{ ref: part.node.ref, name: part.node.name }]
      : []),
    ...part.items,
  ]).slice(0, MAX_ITEM_REFS);
  const buttons = parts.flatMap((part) => [
    ...(BUTTON_ROLES.has(part.node.role)
      ? [{ ref: part.node.ref, name: part.node.name }]
      : []),
    ...part.buttons,
  ]).slice(0, MAX_ITEM_REFS);
  const alert =
    (role === "alert" ? clipped(element.textContent) : undefined) ??
    parts.find((part) => part.alert !== undefined)?.alert;
  const rowFor = (node: AgentNode): string | undefined =>
    rowText !== undefined && rowText !== node.name ? rowText : undefined;

  const withEnrichment = (node: AgentNode, error?: string): AgentNode => {
    const row = rowFor(node);
    return {
      ...node,
      ...(items.length === 0 ? {} : { items }),
      ...(buttons.length === 0 ? {} : { buttons }),
      ...(descendantBusy ? { pending: true } : {}),
      ...(error === undefined ? {} : { error }),
      ...(row === undefined ? {} : { row }),
    };
  };

  if (!described) {
    // Not described itself: it only exists in the snapshot through its children.
    // A node with exactly one child is reported as that child, so a wrapper does
    // not add a level of nesting a model has to learn.
    if (parts.length === 1) {
      return parts[0] ?? null;
    }
    if (parts.length === 0) {
      return null;
    }
    // Several described children: keep them together under the parent's role,
    // which for a plain container is "group".
    const name = accessibleName(element);
    return {
      node: withEnrichment(
        {
          ref: refFor(element),
          role: role ?? "group",
          name,
          children,
        },
        errorTextOf(element) ?? alert,
      ),
      busy,
      items,
      buttons,
      ...(alert === undefined ? {} : { alert }),
      ...(selfRow === undefined ? {} : { rowText: selfRow }),
    };
  }
  const name = accessibleName(element);
  const states = statesOf(element);
  const info = componentInfoFor(element);
  const secret = policyFor(element, "data-agent-secret") !== undefined || info?.secret === true;
  const rawValue = valueOf(element, role, states, info);
  const value = rawValue === undefined ? undefined : secret ? "[redacted]" : rawValue;
  const actions = info === undefined
    ? undefined
    : Object.keys(info.api).filter((key) => typeof info.api[key] === "function").sort();
  const confirm = policyFor(element, "data-agent-confirm")?.value;
  const text =
    children.length === 0
      ? // A leaf: its text is its content (a cell, a paragraph, a static label).
        (element.textContent ?? "").replace(/\s+/gu, " ").trim()
      : undefined;
  const error = errorTextOf(element) ?? alert;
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
  return {
    node: withEnrichment(node, error),
    busy,
    items,
    buttons,
    ...(alert === undefined ? {} : { alert }),
    ...(selfRow === undefined ? {} : { rowText: selfRow }),
  };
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
  if (node.pending === true) {
    parts.push("pending");
  }
  if (node.error !== undefined) {
    parts.push(`error="${node.error}"`);
  }
  if (states?.level !== undefined && node.role === "heading") {
    parts.push(`level=${String(states.level)}`);
  }
  if (node.offPage === true) {
    parts.push("off-page");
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
  agentUsed = true;
  prune(scope);
  const rootElement =
    scope instanceof Document ? (scope.body ?? scope.documentElement) : scope;
  const tree = describeElement(rootElement)?.node ?? {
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
  // Memory comes after the page: components that left it, in the order they went.
  const remembered: AgentNode[] = offPageRecords.map((record) => ({
    ref: "off-" + String(record.sequence),
    role: record.role,
    name: record.name,
    component: record.component,
    offPage: true,
    ...(record.value === undefined ? {} : { value: record.value }),
    ...(record.states === undefined ? {} : { states: record.states }),
  }));
  const described: AgentNode =
    remembered.length === 0
      ? tree
      : { ...tree, children: [...(tree.children ?? []), ...remembered] };
  return {
    role: described.role,
    tree: described,
    focus,
    outline: outlineOf(described),
  };
}

/** The state a described node has right now, for comparing what an action changed. */
interface NodeState {
  readonly ref: string;
  readonly role: string;
  readonly name: string;
  readonly component?: string;
  readonly value?: string;
  readonly checked?: boolean | "mixed";
  readonly selected?: boolean;
  readonly expanded?: boolean;
  readonly pressed?: boolean | "mixed";
  readonly disabled?: boolean;
}

function stateOf(node: AgentNode): NodeState {
  return {
    ref: node.ref,
    role: node.role,
    name: node.name,
    ...(node.component === undefined ? {} : { component: node.component }),
    ...(node.value === undefined ? {} : { value: node.value }),
    ...(node.states?.checked === undefined ? {} : { checked: node.states.checked }),
    ...(node.states?.selected === undefined ? {} : { selected: node.states.selected }),
    ...(node.states?.expanded === undefined ? {} : { expanded: node.states.expanded }),
    ...(node.states?.pressed === undefined ? {} : { pressed: node.states.pressed }),
    ...(node.states?.disabled === undefined ? {} : { disabled: node.states.disabled }),
  };
}

function fingerprint(scope: Element | Document = document.body): Map<string, NodeState> {
  const rootElement = scope instanceof Document ? (scope.body ?? scope.documentElement) : scope;
  const tree = describeElement(rootElement)?.node;
  const map = new Map<string, NodeState>();
  const walk = (node: AgentNode): void => {
    map.set(node.ref, stateOf(node));
    for (const child of node.children ?? []) {
      walk(child);
    }
  };
  if (tree !== undefined) {
    walk(tree);
  }
  return map;
}

/** The ref of whatever has focus, or null. */
function focusedRef(scope: Element | Document = document.body): string | null {
  const doc = scope instanceof Document ? scope : scope.ownerDocument;
  const active = doc?.activeElement;
  if (!(active instanceof Element)) {
    return null;
  }
  let current: Element | null = active;
  while (current !== null) {
    const ref = refs.get(current);
    if (ref !== undefined && registry.get(ref) === current) {
      return ref;
    }
    current = current.parentElement;
  }
  return null;
}

/** What changed between two fingerprints, plus the focus move. */
function diffStates(
  before: Map<string, NodeState>,
  after: Map<string, NodeState>,
  focusBefore: string | null,
  focusAfter: string | null,
): AgentChange[] {
  const changes: AgentChange[] = [];
  const base = (state: NodeState) => ({
    ref: state.ref,
    role: state.role,
    name: state.name,
    ...(state.component === undefined ? {} : { component: state.component }),
  });
  for (const [ref, previous] of before) {
    const next = after.get(ref);
    if (next === undefined) {
      changes.push({ ...base(previous), change: "removed" });
      continue;
    }
    for (const field of ["value", "checked", "selected", "expanded", "pressed", "disabled"] as const) {
      if (previous[field] === next[field]) {
        continue;
      }
      changes.push({
        ...base(next),
        change: field,
        ...(previous[field] === undefined ? {} : { from: previous[field] }),
        ...(next[field] === undefined ? {} : { to: next[field] }),
      });
    }
  }
  for (const [ref, next] of after) {
    if (!before.has(ref)) {
      changes.push({ ...base(next), change: "added" });
    }
  }
  if (focusBefore !== focusAfter) {
    const target = focusAfter === null ? undefined : after.get(focusAfter);
    if (target !== undefined) {
      changes.push({ ...base(target), change: "focus", to: true });
    }
  }
  return changes;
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
  const byRef = all.filter((node) => node.ref === target.trim());
  if (byRef.length === 1) {
    return byRef[0];
  }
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
    if (action.ref.startsWith("off-")) {
      // Memory of a component that left the page: readable, not operable.
      return { reason: "off-page" };
    }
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
export function act(action: AgentAction): AgentResult;
export function act(steps: readonly AgentAction[]): AgentResult[];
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

/**
 * Runs one action and reports what changed around it.
 *
 * The fingerprints are taken of the described tree, not of the DOM: the same walk
 * that produced the snapshot, so "changed" means "something a screen reader would
 * now say differently" rather than "an attribute moved".
 */
function actOne(action: AgentAction): AgentResult {
  agentActionDepth += 1;
  try {
    const scope = document.body;
    const before = fingerprint(scope);
    const focusBefore = focusedRef(scope);
    const result = runOne(action);
    if (result.ok) {
      const after = fingerprint(scope);
      const full: AgentResult = {
        ...result,
        changes: diffStates(before, after, focusBefore, focusedRef(scope)),
      };
      publishAgentAction(action, full);
      return full;
    }
    publishAgentAction(action, result);
    return result;
  } finally {
    agentActionDepth -= 1;
  }
}

function runOne(action: AgentAction): AgentResult {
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
    case "invoke": {
      // The component's own verb. It has to be one the runtime published, so a
      // model cannot reach a private helper by guessing its name.
      const info = componentInfoFor(element);
      if (info === undefined) {
        return withRef({ ok: false, reason: "no-component" });
      }
      const method = info.api[action.action];
      if (typeof method !== "function") {
        return withRef({ ok: false, reason: "unknown-action" });
      }
      try {
        const returned = (method as (...args: unknown[]) => unknown)(...(action.args ?? []));
        flush();
        if (returned instanceof Promise) {
          // A component may return a promise (a button's pending action). The
          // caller gets the result now; the promise is reported, not awaited, so
          // one slow action cannot stall an agent's turn.
          return withRef({ ok: true });
        }
        return withRef({
          ok: true,
          ...(typeof returned === "string" ? { value: returned } : {}),
        });
      } catch (error) {
        return withRef({
          ok: false,
          reason: "action-failed",
          value: error instanceof Error ? error.message : String(error),
        });
      }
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
      "Does one thing, or a list of them in order. A step names its node by `ref` from a snapshot or by `target` (its name or component), and asks for `click`, `focus`, `press` with a `key`, `type` with `text`, or `invoke` with an `action` name (and optional `args`) published on the component. Stops at the first refusal and says why; a step on a node with `confirm` needs `confirmed: true`, which means a person approved it.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["click", "focus", "press", "type", "invoke"] },
        ref: { type: "string" },
        target: { type: "string" },
        key: { type: "string" },
        text: { type: "string" },
        action: { type: "string" },
        args: { type: "array" },
        confirmed: { type: "boolean" },
        steps: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["click", "focus", "press", "type", "invoke"] },
              ref: { type: "string" },
              target: { type: "string" },
              key: { type: "string" },
              text: { type: "string" },
              action: { type: "string" },
              args: { type: "array" },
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

// ── The live feed: observe, history, tools ─────────────────────────────
//
// `snapshot` and `act` answer "what is here" and "do this". These answer the
// questions around them: what changed while nobody asked (`observe`), what an
// agent did and how to take it back (`createHistory`), and how a host's own
// tools join the same surface (`registerAgentTools`).

/** Where a change came from: the last trusted input, or the agent itself. */
export type ObserveSource = InputModality | "programmatic";

export interface ObserveMeta {
  readonly source: ObserveSource;
}

/** >0 while `act` runs: the patches it causes are the agent's own work, which
 * is how `observe` tells a model's click from a person's. */
let agentActionDepth = 0;

const modalityTrackers = new WeakMap<Document, InputModalityTracker>();

function modalityFor(doc: Document): InputModalityTracker {
  let tracker = modalityTrackers.get(doc);
  if (tracker === undefined) {
    tracker = trackInputModality(doc);
    modalityTrackers.set(doc, tracker);
  }
  return tracker;
}

function overlapsScope(within: Element | Document, root: Element): boolean {
  return (
    within instanceof Document ||
    within === root ||
    within.contains(root) ||
    root.contains(within)
  );
}

/**
 * The change feed: hears every committed change to the described UI inside
 * `within` — kit components and host markup alike, because both are described
 * by the same walk `snapshot` uses.
 *
 * Commit detection has two sources: `notifyAgentCommit` from bound primitive
 * instances for kit DOM, and a `MutationObserver` plus input/change/focus events
 * for host markup (property-level writes like an input's `value` never reach a
 * MutationObserver). Everything batches into one microtask scan, so a gesture
 * that moves through twenty frames reports once — at commit. The first scan is
 * a silent baseline: subscribing is not a change.
 *
 * `meta.source` is `"programmatic"` for changes `act` caused and the last
 * trusted modality otherwise; untrusted synthetic events cannot pose as a
 * person because the tracker only hears `isTrusted` input.
 */
export function observe(
  listener: (changes: readonly AgentChange[], meta: ObserveMeta) => void,
  options: { readonly within?: Element | Document } = {},
): Cleanup {
  const within = options.within ?? document.body ?? document.documentElement ?? document;
  let before = fingerprint(within);
  let focusBefore = focusedRef(within);
  let scheduled = false;
  let fromAgent = false;

  const emit = (): void => {
    scheduled = false;
    const programmatic = fromAgent;
    fromAgent = false;
    prune(within);
    const after = fingerprint(within);
    const focusAfter = focusedRef(within);
    const changes = diffStates(before, after, focusBefore, focusAfter);
    before = after;
    focusBefore = focusAfter;
    if (changes.length === 0) {
      return;
    }
    const doc = within instanceof Document ? within : within.ownerDocument;
    listener(changes, {
      source: programmatic
        ? "programmatic"
        : doc === null
          ? "none"
          : modalityFor(doc).current,
    });
  };

  const schedule = (): void => {
    if (agentActionDepth > 0) {
      fromAgent = true;
    }
    if (scheduled) {
      return;
    }
    scheduled = true;
    queueMicrotask(emit);
  };

  const onCommit = (root: Element): void => {
    if (overlapsScope(within, root)) {
      schedule();
    }
  };
  commitListeners.add(onCommit);

  const observer = new MutationObserver(schedule);
  observer.observe(within, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });

  const onDomEvent = (): void => schedule();
  within.addEventListener("input", onDomEvent, true);
  within.addEventListener("change", onDomEvent, true);
  within.addEventListener("focusin", onDomEvent, true);
  within.addEventListener("focusout", onDomEvent, true);

  return () => {
    commitListeners.delete(onCommit);
    observer.disconnect();
    within.removeEventListener("input", onDomEvent, true);
    within.removeEventListener("change", onDomEvent, true);
    within.removeEventListener("focusin", onDomEvent, true);
    within.removeEventListener("focusout", onDomEvent, true);
  };
}


/** Change kinds `undo` can take back by re-issuing the inverse gesture. */
const CLICK_INVERSE = new Set<AgentChange["change"]>([
  "checked",
  "pressed",
  "selected",
  "expanded",
]);

/** The AgentStates key a change kind reads back for its current value. */
const STATE_KEY: Partial<Record<AgentChange["change"], keyof AgentStates>> = {
  checked: "checked",
  pressed: "pressed",
  selected: "selected",
  expanded: "expanded",
};

/** A native field the host owns: kit components keep their value in state, so
 * writing `.value` on kit DOM would be a lie the next render erases. */
function isHostEditable(
  element: Element,
): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return (
    (element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement) &&
    !isRegisteredAgentElement(element)
  );
}

function isRestorable(change: AgentChange): boolean {
  const element = registry.get(change.ref);
  if (element === undefined || !element.isConnected) {
    return false;
  }
  if (CLICK_INVERSE.has(change.change)) {
    return true;
  }
  return (
    change.change === "value" &&
    (isHostEditable(element) || componentInfoFor(element)?.agent !== undefined)
  );
}

export interface AgentHistoryEntry {
  readonly action: AgentAction;
  readonly result: AgentResult;
  readonly at: number;
  readonly source: ObserveSource;
  /** Whether `undo` could take anything back: it has a restorable change. */
  readonly undoable: boolean;
  readonly undone: boolean;
}

export interface AgentUndoReport {
  readonly ok: boolean;
  readonly reason?: "nothing-to-undo";
  readonly restored: readonly AgentChange[];
  readonly skipped: readonly { readonly change: AgentChange; readonly reason: string }[];
}

interface StoredEntry {
  action: AgentAction;
  result: AgentResult;
  at: number;
  source: ObserveSource;
  undoable: boolean;
  undone: boolean;
}

interface HistorySink {
  readonly within: Element | Document;
  record(entry: StoredEntry): void;
}

const historySinks = new Set<HistorySink>();

/** `act` publishes every step here; with no history alive the check is one
 * Set.size read, so acting stays free when nobody is listening. */
function publishAgentAction(action: AgentAction, result: AgentResult): void {
  if (historySinks.size === 0) {
    return;
  }
  const raw: StoredEntry = {
    action,
    result,
    at: Date.now(),
    source: "programmatic",
    undoable: result.ok && (result.changes ?? []).some(isRestorable),
    undone: false,
  };
  for (const sink of historySinks) {
    sink.record(raw);
  }
}

function entryWithin(within: Element | Document, entry: StoredEntry): boolean {
  if (
    within === document ||
    within === document.body ||
    within === document.documentElement
  ) {
    return true;
  }
  if (entry.result.ok) {
    for (const change of entry.result.changes ?? []) {
      const element = registry.get(change.ref);
      if (element !== undefined && element.isConnected && within.contains(element)) {
        return true;
      }
    }
  }
  const found = resolveActionTarget(entry.action);
  return "element" in found && within.contains(found.element);
}

function undoEntry(entry: StoredEntry): AgentUndoReport {
  const restored: AgentChange[] = [];
  const skipped: { change: AgentChange; reason: string }[] = [];
  const changes = entry.result.ok ? (entry.result.changes ?? []) : [];
  for (let index = changes.length - 1; index >= 0; index -= 1) {
    const change = changes[index];
    if (change === undefined) {
      continue;
    }
    const element = registry.get(change.ref);
    if (element === undefined || !element.isConnected) {
      skipped.push({ change, reason: "gone" });
      continue;
    }
    const key = STATE_KEY[change.change];
    if (key !== undefined && change.to !== undefined) {
      const now = statesOf(element)?.[key];
      if (now !== undefined && now !== change.to) {
        skipped.push({ change, reason: "state-moved" });
        continue;
      }
    }
    if (CLICK_INVERSE.has(change.change)) {
      fire(element, new MouseEvent("click", { bubbles: true, cancelable: true }));
      restored.push(change);
      continue;
    }
    if (change.change === "value" && isHostEditable(element)) {
      if (typeof change.from === "string") {
        element.value = change.from;
        fire(element, new Event("input", { bubbles: true }));
        restored.push(change);
      } else {
        skipped.push({ change, reason: "no-previous-value" });
      }
      continue;
    }
    if (change.change === "value") {
      const contract = componentInfoFor(element)?.agent;
      if (contract !== undefined) {
        const from = change.from;
        const to = typeof change.to === "string" ? change.to : undefined;
        const now = contract.state();
        if (typeof from !== "string") {
          skipped.push({ change, reason: "no-previous-value" });
        } else if (to !== undefined && now !== undefined && now !== to) {
          skipped.push({ change, reason: "state-moved" });
        } else if (contract.restore(from)) {
          restored.push(change);
        } else {
          skipped.push({ change, reason: "restore-failed" });
        }
        continue;
      }
    }
    skipped.push({ change, reason: "not-undoable" });
  }
  return { ok: true, restored, skipped };
}

export interface AgentHistory {
  /** What the agent did inside this history's scope, oldest first. */
  readonly entries: readonly AgentHistoryEntry[];
  /** Takes back the newest undoable entry: inverse gestures in reverse order.
   * What cannot be taken back is named in `skipped`, never silently dropped. */
  undo(): AgentUndoReport;
  subscribe(listener: (entry: AgentHistoryEntry) => void): () => void;
  clear(): void;
  dispose(): void;
}

/**
 * A journal of `act` calls. Unlike a snapshot registry, the record is the
 * change list `act` already computed — undo re-issues the inverse gesture
 * (a click toggles a checkable back, a host field gets its old value) and
 * reports what it could not restore. Components that want semantic restore
 * opt into `AgentContract` later; until then kit-component values are
 * honestly `skipped`, not faked.
 */
export function createHistory(
  options: { readonly within?: Element | Document } = {},
): AgentHistory {
  const within =
    options.within ?? document.body ?? document.documentElement ?? document;
  const stored: StoredEntry[] = [];
  const listeners = new Set<(entry: AgentHistoryEntry) => void>();

  const sink: HistorySink = {
    within,
    record(raw) {
      if (!entryWithin(within, raw)) {
        return;
      }
      const entry: StoredEntry = { ...raw, undone: false };
      stored.push(entry);
      for (const listener of listeners) {
        listener(entry);
      }
    },
  };
  historySinks.add(sink);

  return {
    get entries() {
      return stored;
    },
    undo() {
      for (let index = stored.length - 1; index >= 0; index -= 1) {
        const entry = stored[index];
        if (entry === undefined || !entry.undoable || entry.undone) {
          continue;
        }
        entry.undone = true;
        return undoEntry(entry);
      }
      return { ok: false, reason: "nothing-to-undo", restored: [], skipped: [] };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    clear() {
      stored.length = 0;
    },
    dispose() {
      historySinks.delete(sink);
      listeners.clear();
    },
  };
}

export interface AgentToolSpec {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly annotations?: Record<string, boolean>;
  readonly execute?: (
    input: Record<string, unknown>,
    context?: { readonly signal?: AbortSignal },
  ) => unknown;
}

export interface AgentGuardStep {
  readonly action: AgentAction;
  readonly confirm?: string;
  readonly ref?: string;
  readonly component?: string;
  readonly signal?: AbortSignal;
}

export type AgentAllow = (step: AgentGuardStep) => boolean | Promise<boolean>;

export interface CreateAgentOptions {
  /** Guard evaluated before running a step (and required for async confirmation prompts). */
  readonly allow?: AgentAllow;
  /** Maximum milliseconds to wait for `allow` before aborting and refusing (default 300_000). */
  readonly timeout?: number;
  /** Default DOM scope used by `snapshot()` when no scope argument is passed. */
  readonly scope?: Element | Document;
}

export interface AgentInstance {
  snapshot(scope?: Element | Document): AgentSnapshot;
  query(options?: AgentQuery): AgentNode[];
  act(action: AgentAction): Promise<AgentResult>;
  act(steps: readonly AgentAction[]): Promise<AgentResult[]>;
  observe: typeof observe;
  createHistory: typeof createHistory;
  readonly tools: readonly AgentToolSpec[];
  registerTools(tools: readonly AgentToolSpec[]): Cleanup;
}

const DEFAULT_ALLOW_TIMEOUT_MS = 300_000;

async function authorizeStep(
  step: AgentAction,
  allow: AgentAllow | undefined,
  timeoutMs: number,
): Promise<
  | { readonly ok: true; readonly step: AgentAction }
  | { readonly ok: false; readonly result: AgentResult }
> {
  if (allow === undefined) {
    return { ok: true, step };
  }
  const resolved =
    step.kind === "press" && step.ref === undefined && step.target === undefined
      ? undefined
      : resolveActionTarget(step);
  const element = resolved !== undefined && "element" in resolved ? resolved.element : undefined;
  const ref = element === undefined ? step.ref : refs.get(element) ?? step.ref;
  const confirm = element === undefined ? undefined : policyFor(element, "data-agent-confirm")?.value;
  const component = element === undefined ? undefined : componentInfoFor(element)?.component;
  const controller = typeof AbortController === "function" ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const decision = await Promise.race<boolean>([
      Promise.resolve(
        allow({
          action: step,
          ...(confirm !== undefined && confirm !== "" ? { confirm } : {}),
          ...(ref !== undefined ? { ref } : {}),
          ...(component !== undefined ? { component } : {}),
          ...(controller === undefined ? {} : { signal: controller.signal }),
        }),
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => {
          controller?.abort();
          resolve(false);
        }, timeoutMs);
      }),
    ]);
    if (!decision) {
      return {
        ok: false,
        result: {
          ok: false,
          reason: "refused",
          ...(confirm !== undefined && confirm !== "" ? { confirm } : {}),
          ...(ref !== undefined ? { ref } : {}),
        },
      };
    }
    return {
      ok: true,
      step: confirm !== undefined && confirm !== "" ? { ...step, confirmed: true } : step,
    };
  } catch {
    return {
      ok: false,
      result: {
        ok: false,
        reason: "refused",
        ...(confirm !== undefined && confirm !== "" ? { confirm } : {}),
        ...(ref !== undefined ? { ref } : {}),
      },
    };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    controller?.abort();
  }
}

/**
 * High-level page agent handle with optional async `allow` confirmation guard,
 * matching the `snapshot` / `query` / `act` / `observe` / `registerTools` workflow.
 */
export function createAgent(options: CreateAgentOptions = {}): AgentInstance {
  const timeoutMs = options.timeout ?? DEFAULT_ALLOW_TIMEOUT_MS;
  async function runSingle(step: AgentAction): Promise<AgentResult> {
    const auth = await authorizeStep(step, options.allow, timeoutMs);
    if (!auth.ok) return auth.result;
    return actOne(auth.step);
  }
  function runAct(action: AgentAction): Promise<AgentResult>;
  function runAct(steps: readonly AgentAction[]): Promise<AgentResult[]>;
  async function runAct(
    action: AgentAction | readonly AgentAction[],
  ): Promise<AgentResult | AgentResult[]> {
    if (Array.isArray(action)) {
      const results: AgentResult[] = [];
      for (const step of action) {
        const result = await runSingle(step);
        results.push(result);
        if (!result.ok) return results;
      }
      return results;
    }
    return runSingle(action as AgentAction);
  }
  const instance: AgentInstance = {
    snapshot: (scope = options.scope) => snapshot(scope),
    query: (q) => query(q),
    act: runAct,
    observe,
    createHistory,
    get tools() {
      return agentToolSurface();
    },
    registerTools: (tools) => registerAgentToolsWith(tools, instance),
  };
  return instance;
}

const hostAgentTools: AgentToolSpec[] = [];

/** The whole tool surface: the kit's own tools plus whatever hosts registered. */
export function agentToolSurface(): readonly AgentToolSpec[] {
  return hostAgentTools.length === 0 ? agentTools : [...agentTools, ...hostAgentTools];
}

function defaultAnnotationsFor(name: string): Record<string, boolean> {
  return {
    readOnlyHint: name === "snapshot" || name === "query",
    untrustedContentHint: true,
    consequentialHint: name === "act",
  };
}

interface AgentToolRunner {
  snapshot(): AgentSnapshot;
  query(options?: AgentQuery): AgentNode[];
  act(action: AgentAction): AgentResult | Promise<AgentResult>;
  act(steps: readonly AgentAction[]): AgentResult[] | Promise<AgentResult[]>;
}

function withDefaultExecutor(tool: AgentToolSpec, runner: AgentToolRunner): AgentToolSpec {
  if (tool.execute !== undefined) {
    return tool.annotations === undefined
      ? { ...tool, annotations: defaultAnnotationsFor(tool.name) }
      : tool;
  }
  const annotations = tool.annotations ?? defaultAnnotationsFor(tool.name);
  if (tool.name === "snapshot") {
    return { ...tool, annotations, execute: () => runner.snapshot() };
  }
  if (tool.name === "query") {
    return { ...tool, annotations, execute: (input) => runner.query(input as AgentQuery) };
  }
  if (tool.name === "act") {
    return {
      ...tool,
      annotations,
      execute: (input) =>
        Array.isArray((input as { steps?: unknown }).steps)
          ? runner.act((input as { steps: readonly AgentAction[] }).steps)
          : runner.act(input as unknown as AgentAction),
    };
  }
  return tool;
}

function registerAgentToolsWith(
  tools: readonly AgentToolSpec[],
  runner: AgentToolRunner,
): Cleanup {
  const kitNames: ReadonlySet<string> = new Set(agentTools.map((tool) => tool.name));
  const addedHost: AgentToolSpec[] = [];
  const controller = typeof AbortController === "function" ? new AbortController() : undefined;
  const regOptions = controller === undefined ? undefined : { signal: controller.signal };
  const register = (
    host:
      | { modelContext?: { registerTool?: (tool: AgentToolSpec, options?: unknown) => unknown } }
      | undefined,
    payload: AgentToolSpec,
  ): void => {
    try {
      host?.modelContext?.registerTool?.(payload, regOptions);
    } catch {
      // A rejecting WebMCP host must not break the surface the tools joined.
    }
  };
  for (const tool of tools) {
    if (!kitNames.has(tool.name)) {
      hostAgentTools.push(tool);
      addedHost.push(tool);
    }
    const payload = withDefaultExecutor(tool, runner);
    const nav =
      typeof navigator === "undefined"
        ? undefined
        : (navigator as { modelContext?: { registerTool?: (tool: AgentToolSpec, options?: unknown) => unknown } });
    const doc =
      typeof document === "undefined"
        ? undefined
        : (document as unknown as {
            modelContext?: { registerTool?: (tool: AgentToolSpec, options?: unknown) => unknown };
          });
    register(nav, payload);
    register(doc, payload);
  }
  return () => {
    controller?.abort();
    for (const tool of addedHost) {
      const idx = hostAgentTools.indexOf(tool);
      if (idx >= 0) hostAgentTools.splice(idx, 1);
    }
  };
}

/**
 * Merges host-provided tool schemas into the agent surface and registers them
 * with WebMCP (`navigator.modelContext` / `document.modelContext`) where offered.
 * Passing `agentTools` itself exposes the kit's three tools the same way without
 * duplicating them in `agentToolSurface()`.
 */
export function registerAgentTools(tools: readonly AgentToolSpec[]): Cleanup {
  return registerAgentToolsWith(tools, { snapshot, query, act });
}

/** Alias of {@link registerAgentTools} matching `@ui-sdk`'s `registerTools` naming. */
export const registerTools = registerAgentTools;

/** Forgets every ref and the memory of components that left the page. A host calls
 * this when it tears a page down; refs are also pruned on each snapshot, so this is
 * only needed to release the registry and to start a session clean. */
export function resetAgentRefs(): void {
  registry.clear();
  offPageRecords.length = 0;
}

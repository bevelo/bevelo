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
// @experimental

import { listen } from "@bevelo/runtime/events";
import { accessibleName, accessibleRole, isLaidOutAsBlock } from "./a11y";
import { isBlockTag } from "./foundation/text-name";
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
  type AgentActionSpec,
  type AgentArgSpec,
  type AgentComponentInfo,
  type AgentContract,
} from "./kernel/agent-hooks";
import { flush, type Cleanup } from "./signal";

export type { AgentActionSpec, AgentArgSpec, AgentComponentInfo, AgentContract };
export type { AgentActionSpecs, AgentArgType } from "./kernel/agent-hooks";
export {
  notifyAgentCommit,
  registerAgentComponent,
  registerAgentElement,
  unregisterAgentComponent,
  unregisterAgentElement,
};

const commitListeners = /* @__PURE__ */ new Set<(root: Element) => void>();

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
  const secret = isSecret(described) || info.secret === true;
  const rawValue = valueOf(described, role, states, info);
  offPageSequence += 1;
  offPageRecords.push({
    sequence: offPageSequence,
    component: info.component,
    role,
    name,
    ...(rawValue === undefined ? {} : { value: secret ? redacted(rawValue) : rawValue }),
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
  readonly orientation?: "horizontal" | "vertical";
  readonly required?: boolean;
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
  /** The kit component behind this element. Absent for a node a host wrote
   * itself, and on the nodes inside a component: only the component's own node
   * carries it. */
  readonly component?: string;
  /** The methods `invoke` can call on the component, as signatures such as
   * `goTo(page: number)`. `invoke` takes the name before the parenthesis. */
  readonly actions?: readonly string[];
  /** The keys that run this node from anywhere, from `aria-keyshortcuts`. */
  readonly keyshortcuts?: string;
  /** What this item stands for in its component's actions (its `data-value`):
   * the id `toggle`, `select` or `remove` take, which is not always its name. */
  readonly key?: string;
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
  /** Present when `ok` is false. */
  readonly reason?: AgentRefusal;
  /** Why, in a sentence a model can act on: what is disabled, which signature
   * an action takes, what the arguments got wrong. */
  readonly message?: string;
  /** What a person has to approve, for a confirmation the caller has to put in
   * front of them. */
  readonly confirm?: string;
  /** The value the action left behind when it wrote one, or what an `invoke`
   * returned (JSON for anything but a string). A secret field reads
   * `"[redacted]"`. */
  readonly value?: string;
  /** The ref the action ran against, so a caller can snapshot or act on it again. */
  readonly ref?: string;
  /** What the action changed, read after the UI committed it. Empty when it
   * changed nothing visible. */
  readonly changes?: readonly AgentChange[];
  /** For `ambiguous`: every node the target named. Act again with one `ref`. */
  readonly candidates?: readonly AgentCandidate[];
  /** For `unknown-target`: the names closest to what was asked for. */
  readonly suggestions?: readonly string[];
}

/** Why an action was refused. */
export type AgentRefusal =
  | "unknown-ref"
  | "unknown-target"
  | "ambiguous"
  | "off-page"
  | "disabled"
  | "not-a-field"
  | "not-focusable"
  | "read-only"
  | "confirmation-required"
  | "nothing-focused"
  | "no-component"
  | "unknown-action"
  | "invalid-args"
  | "action-failed"
  | "no-effect"
  | "refused";

/** One node a target could mean. */
export interface AgentCandidate {
  readonly ref: string;
  readonly role: string;
  readonly name: string;
  readonly component?: string;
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
    | "text"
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
  /** An added node's text, so a confirmation line that appeared reads in the
   * change itself. */
  readonly text?: string;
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
const DESCRIBED_ROLES = /* @__PURE__ */ new Set([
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
const SKIPPED_TAGS = /* @__PURE__ */ new Set(["script", "style", "template", "noscript", "head"]);


/** Roles whose descendants a snapshot flattens into `items`. */
const ITEM_ROLES = /* @__PURE__ */ new Set([
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "row",
  "tab",
  "treeitem",
]);
const BUTTON_ROLES = /* @__PURE__ */ new Set(["button"]);
/** Roles that make their text a `row` for everything inside them. */
const ROW_ROLES = /* @__PURE__ */ new Set([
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
/** How much of a node's text one outline line repeats. */
const MAX_OUTLINE_TEXT = 80;

/** ref -> element, pruned on every snapshot, with the reverse index for lookups. */
const registry = /* @__PURE__ */ new Map<string, Element>();
const refs = /* @__PURE__ */ new WeakMap<Element, string>();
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
  const orientation = element.getAttribute("aria-orientation");
  if (orientation === "horizontal" || orientation === "vertical") {
    states.orientation = orientation;
  }
  if (element.hasAttribute("required") || element.getAttribute("aria-required") === "true") {
    states.required = true;
  }
  return Object.keys(states).length === 0 ? undefined : states;
}

/** A heading's level, from its tag. `undefined` for everything else: a level of 0
 * on every node would be noise in the snapshot. */
function headingLevel(element: Element): number | undefined {
  const match = /^h([1-6])$/u.exec(element.tagName.toLowerCase());
  return match === null ? undefined : Number(match[1]);
}

/** A form field's value: what the field shows when it is a native field (a
 * combobox's typed query, one code box's digit), the component's own value
 * otherwise, then the ARIA value. */
function valueOf(
  element: Element,
  role: string,
  states: AgentStates | undefined,
  info?: AgentComponentInfo,
): string | undefined {
  const readable = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
  if (readable && role !== "checkbox" && role !== "radio") {
    return (element as HTMLInputElement | HTMLTextAreaElement).value;
  }
  if (element instanceof HTMLSelectElement) {
    return element.value;
  }
  const contractValue = info?.agent?.state();
  if (contractValue !== undefined) {
    return contractValue;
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

const REDACTED = "[redacted]";
const passwordFields = /* @__PURE__ */ new WeakSet<HTMLInputElement>();

/** Whether a field's value must never reach a transcript: a password input
 * (revealed or not, its component says so), a kit component marked secret, or
 * host markup under `data-agent-secret`. */
function isSecret(element: Element): boolean {
  if (element instanceof HTMLInputElement) {
    // A revealed password is still one: the field that was a password once,
    // or says it holds one, stays redacted while it shows plain text.
    const autocomplete = element.autocomplete.toLowerCase();
    if (element.type === "password" || autocomplete.includes("password")) {
      passwordFields.add(element);
    }
    if (passwordFields.has(element)) {
      return true;
    }
  }
  return policyFor(element, "data-agent-secret") !== undefined || componentInfoFor(element)?.secret === true;
}

/** A secret value as a transcript may show it: whether it is filled, not what with. */
function redacted(value: string): string {
  return value === "" ? "" : REDACTED;
}

/** A node that stands for a kit component whose registered element is a
 * wrapper the snapshot walked through: the component's name, actions and value
 * move onto it. Only that node carries them; a paragraph inside a dialog is the
 * dialog's content, not the dialog. */
function withComponent(node: AgentNode, info: AgentComponentInfo, wrapper: Element): AgentNode {
  const actions = signaturesOf(info);
  const contractValue = node.value === undefined ? info.agent?.state() : undefined;
  const value =
    contractValue === undefined ? undefined : info.secret === true || isSecret(wrapper) ? redacted(contractValue) : contractValue;
  return {
    ...node,
    component: info.component,
    ...(actions.length === 0 ? {} : { actions }),
    ...(value === undefined ? {} : { value }),
  };
}

/** The published signature of each action, such as `goTo(page: number)`. */
function signaturesOf(info: AgentComponentInfo): string[] {
  return Object.keys(info.api)
    .filter((key) => typeof info.api[key] === "function")
    .sort()
    .map((key) => {
      const spec = info.specs?.[key];
      if (spec === undefined) {
        return `${key}(...args)`;
      }
      const params = Object.entries(spec.args ?? {}).map(([name, type]) => {
        if (typeof type !== "string") {
          return `${name}: ${type.map((value) => JSON.stringify(value)).join(" | ")}`;
        }
        const optional = type.endsWith("?");
        return `${name}${optional ? "?" : ""}: ${optional ? type.slice(0, -1) : type}`;
      });
      return `${key}(${params.join(", ")})`;
    });
}

/** What a person must approve before an agent acts on this element, from the
 * nearest `data-agent-confirm`. An empty mark asks for the approval the
 * surrounding dialog already puts to a person: its name and description. */
function confirmFor(element: Element): string | undefined {
  const policy = policyFor(element, "data-agent-confirm");
  if (policy === undefined) {
    return undefined;
  }
  if (policy.value !== "") {
    return policy.value;
  }
  const dialog = element.closest("[role=alertdialog], [role=dialog], dialog");
  const source = dialog ?? element;
  const described = (source.getAttribute("aria-describedby") ?? "")
    .split(/\s+/u)
    .map((id) => clipped(id === "" ? undefined : source.ownerDocument.getElementById(id)?.textContent))
    .filter((text): text is string => text !== undefined);
  const action = accessibleName(element);
  const subject = [accessibleName(source), ...described].filter((text) => text !== "").join(". ");
  return dialog === null || subject === "" ? action || "Confirm" : `${action || "Confirm"}: ${subject}`;
}

/** An element's text as separate words: block children are joined with a space,
 * hidden subtrees are left out, so "Step 1Done" reads "Step 1 Done". */
function textOf(element: Element): string {
  let text = "";
  const walk = (node: Node): void => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        text += child.nodeValue ?? "";
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) {
        continue;
      }
      const childElement = child as Element;
      const tag = childElement.tagName.toLowerCase();
      if (SKIPPED_TAGS.has(tag) || !isExposedSelf(childElement)) {
        continue;
      }
      const block = isBlockTag(tag) || isLaidOutAsBlock(childElement);
      if (block) {
        text += " ";
      }
      walk(childElement);
      if (block) {
        text += " ";
      }
    }
  };
  walk(element);
  return text.replace(/\s+/gu, " ").trim();
}

/** Whether an element itself hides its subtree; the ancestors were already checked. */
function isExposedSelf(element: Element): boolean {
  return (
    !element.hasAttribute("hidden") &&
    !element.hasAttribute("inert") &&
    element.getAttribute("aria-hidden") !== "true"
  );
}

function describeElement(
  element: Element,
  rowText?: string,
): Described | null {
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
    // not add a level of nesting a model has to learn. A kit component's wrapper
    // hands its component to that child, or keeps it on the group that holds
    // several.
    // A component registered on several of its parts (a combobox's root and
    // its input) is named once, on the innermost part that carries it.
    const registered = getRegisteredAgentComponent(element);
    const wrapper =
      registered !== undefined && parts.some((part) => part.node.component === registered.component)
        ? undefined
        : registered;
    const only = parts.length === 1 ? parts[0] : undefined;
    if (only !== undefined && (wrapper === undefined || only.node.component === undefined)) {
      return wrapper === undefined ? only : { ...only, node: withComponent(only.node, wrapper, element) };
    }
    if (parts.length === 0) {
      return null;
    }
    // Several described children: keep them together under the parent's role,
    // which for a plain container is "group".
    const name = accessibleName(element);
    const group: AgentNode = { ref: refFor(element), role: role ?? "group", name, children };
    return {
      node: withEnrichment(
        wrapper === undefined ? group : withComponent(group, wrapper, element),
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
  const info = getRegisteredAgentComponent(element);
  const rawValue = valueOf(element, role, states, info);
  const value = rawValue === undefined ? undefined : isSecret(element) ? redacted(rawValue) : rawValue;
  const actions = info === undefined ? undefined : signaturesOf(info);
  const confirm = confirmFor(element);
  const keyshortcuts = clipped(element.getAttribute("aria-keyshortcuts"));
  const dataValue = info === undefined && value === undefined ? element.getAttribute("data-value") : null;
  const key = dataValue === null || dataValue === "" || dataValue === name ? undefined : dataValue;
  const text =
    children.length === 0
      ? // A leaf: its text is its content (a cell, a paragraph, a static label).
        textOf(element).slice(0, MAX_TEXT)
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
    ...(keyshortcuts === undefined ? {} : { keyshortcuts }),
    ...(key === undefined ? {} : { key }),
    ...(confirm === undefined ? {} : { confirm }),
    ...(text === undefined || text === "" || text === name || value !== undefined ? {} : { text }),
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
  if (node.text !== undefined) {
    parts.push(
      `text="${node.text.length > MAX_OUTLINE_TEXT ? node.text.slice(0, MAX_OUTLINE_TEXT - 1) + "…" : node.text}"`,
    );
  }
  if (node.value !== undefined) {
    parts.push(`value="${node.value}"`);
  }
  if (node.key !== undefined) {
    parts.push(`key="${node.key}"`);
  }
  if (node.keyshortcuts !== undefined) {
    parts.push(`keys="${node.keyshortcuts}"`);
  }
  if (states?.current !== undefined) {
    parts.push(`current=${states.current}`);
  }
  if (states?.orientation !== undefined) {
    parts.push(states.orientation);
  }
  if (states?.required === true) {
    parts.push("required");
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
    parts.push(`actions=${node.actions.join("; ")}`);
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
  readonly text?: string;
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
    ...(node.text === undefined ? {} : { text: node.text }),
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

/** A nameless group the snapshot made to hold siblings together: the page
 * regrouping them is not something a person sees appear or go. */
function isStructural(state: NodeState): boolean {
  return state.role === "group" && state.name === "" && state.component === undefined;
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
  // A framework that re-renders a list may replace every row's element. A row
  // that went and a row that came with the same role, name and component, in
  // the same order, are the same row to a person: diff them, do not report a
  // removal and an addition.
  const identity = (state: NodeState): string =>
    [state.role, state.name, state.component ?? "", state.name === "" ? (state.text ?? "") : ""].join("\u0000");
  const arrived = new Map<string, NodeState[]>();
  for (const [ref, next] of after) {
    if (!before.has(ref) && !isStructural(next)) {
      const key = identity(next);
      arrived.set(key, [...(arrived.get(key) ?? []), next]);
    }
  }
  const replaced = new Set<string>();
  for (const [ref, previous] of before) {
    let next = after.get(ref);
    if (next === undefined) {
      if (isStructural(previous)) {
        continue;
      }
      next = arrived.get(identity(previous))?.shift();
      if (next === undefined) {
        changes.push({ ...base(previous), change: "removed" });
        continue;
      }
      replaced.add(next.ref);
    }
    for (const field of ["value", "text", "checked", "selected", "expanded", "pressed", "disabled"] as const) {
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
    if (!before.has(ref) && !replaced.has(ref) && !isStructural(next)) {
      changes.push({ ...base(next), change: "added", ...(next.text === undefined ? {} : { text: next.text }) });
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
  return (
    element.hasAttribute("disabled") ||
    element.getAttribute("aria-disabled") === "true" ||
    element.matches(":disabled")
  );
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
    candidates =
      "node" in within
        ? nodesIn(within.node).slice(1)
        : within.reason === "ambiguous"
          ? within.matches.flatMap((node) => nodesIn(node).slice(1))
          : [];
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

type FoundNode =
  | { readonly node: AgentNode }
  | { readonly reason: "ambiguous"; readonly matches: readonly AgentNode[] }
  | { readonly reason: "unknown-target"; readonly suggestions: readonly string[] };

const MAX_CANDIDATES = 10;

/**
 * Resolves a ref or words to one described node: a ref, then an exact name, then
 * a component name, then whole words. The first rule that matches anything
 * decides: one match is the node, several are `ambiguous`, so "Size" never picks
 * one of a combobox and a listbox both named "Size" by document order.
 */
function findNode(tree: AgentNode, target: string): FoundNode {
  const all = nodesIn(tree).filter((node) => node.offPage !== true);
  const wanted = target.trim().toLowerCase();
  const rules: ((node: AgentNode) => boolean)[] = [
    (node) => node.ref === target.trim(),
    (node) => node.name.toLowerCase() === wanted,
    (node) => node.component !== undefined && node.component.toLowerCase() === wanted,
    (node) => [node.name, node.component ?? "", node.text ?? ""].some((surface) => matchesWords(surface, target)),
  ];
  for (const rule of rules) {
    const matches = all.filter(rule);
    if (matches.length === 1 && matches[0] !== undefined) {
      return { node: matches[0] };
    }
    if (matches.length > 1) {
      return { reason: "ambiguous", matches };
    }
  }
  return { reason: "unknown-target", suggestions: closestNames(all, wanted) };
}

/** The named nodes whose names share the most of the target, best first. */
function closestNames(nodes: readonly AgentNode[], wanted: string): string[] {
  const words = wanted.split(/[^a-z0-9]+/u).filter((word) => word !== "");
  const scored = new Map<string, number>();
  for (const node of nodes) {
    const name = node.name.toLowerCase();
    if (name === "") {
      continue;
    }
    const score =
      words.filter((word) => name.includes(word)).length * 2 +
      (name.includes(wanted) || wanted.includes(name) ? 3 : 0) +
      sharedPrefix(name, wanted) / 10;
    if (score > (scored.get(node.name) ?? 0)) {
      scored.set(node.name, score);
    }
  }
  return [...scored]
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name]) => name);
}

function sharedPrefix(a: string, b: string): number {
  let length = 0;
  while (length < a.length && length < b.length && a[length] === b[length]) {
    length += 1;
  }
  return length;
}

function candidateOf(node: AgentNode): AgentCandidate {
  return {
    ref: node.ref,
    role: node.role,
    name: node.name,
    ...(node.component === undefined ? {} : { component: node.component }),
  };
}

type ResolvedTarget =
  | { readonly element: Element }
  | {
      readonly reason: AgentRefusal;
      readonly message?: string;
      readonly candidates?: readonly AgentCandidate[];
      readonly suggestions?: readonly string[];
    };

/** The element to act on: a ref, or the node the words name. */
function resolveActionTarget(action: AgentTarget): ResolvedTarget {
  if (action.ref !== undefined) {
    if (action.ref.startsWith("off-")) {
      // Memory of a component that left the page: readable, not operable.
      return { reason: "off-page", message: "That component left the page; its node is memory, not a handle." };
    }
    const element = resolve(action.ref);
    return element === undefined
      ? { reason: "unknown-ref", message: `${action.ref} is not on the page any more; snapshot again.` }
      : { element };
  }
  if (action.target === undefined) {
    return { reason: "unknown-ref", message: "Name the node with `ref` or `target`." };
  }
  const found = findNode(snapshot().tree, action.target);
  if (!("node" in found)) {
    if (found.reason === "ambiguous") {
      return {
        reason: "ambiguous",
        message: `${String(found.matches.length)} nodes match "${action.target}"; act again with one ref.`,
        candidates: found.matches.slice(0, MAX_CANDIDATES).map(candidateOf),
      };
    }
    return {
      reason: "unknown-target",
      message: `Nothing is named "${action.target}".`,
      ...(found.suggestions.length === 0 ? {} : { suggestions: found.suggestions }),
    };
  }
  const element = resolve(found.node.ref);
  return element === undefined ? { reason: "unknown-ref", message: "That node left the page; snapshot again." } : { element };
}

/**
 * Does the one thing a user would do next, or a list of them in order.
 *
 * Every action dispatches the event the component already listens for, then
 * waits for the UI to commit what it caused before it reads `changes`: React,
 * Vue and Svelte render a microtask or a frame after the event, and a diff read
 * any earlier reports nothing. Calls run one at a time in the order they were
 * made, so two callers never read each other's half-committed state.
 *
 * A refused action says why (`ambiguous`, `disabled`, `confirmation-required`,
 * `invalid-args`, `no-effect`, …) with a `message`, instead of silently doing
 * nothing. A batch stops at the first refusal.
 */
export function act(action: AgentAction): Promise<AgentResult>;
export function act(steps: readonly AgentAction[]): Promise<AgentResult[]>;
export async function act(
  action: AgentAction | readonly AgentAction[],
): Promise<AgentResult | AgentResult[]> {
  if (Array.isArray(action)) {
    const results: AgentResult[] = [];
    for (const step of action as readonly AgentAction[]) {
      const result = await actOne(step);
      results.push(result);
      if (!result.ok) {
        return results;
      }
    }
    return results;
  }
  return actOne(action as AgentAction);
}

/** The tail of the act queue: each call starts when the previous one settled. */
let actQueue: Promise<unknown> = Promise.resolve();

/** How long `act` waits for a frame before it reads the result anyway: a
 * background tab runs no frames, and an agent must not hang on one. */
const COMMIT_FRAME_TIMEOUT_MS = 50;

/** Resolves once the frameworks have committed what an event caused: after the
 * microtasks they render in, and after the next frame for the ones that batch
 * to it. */
function afterCommit(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        setTimeout(finish, 0);
      });
      setTimeout(finish, COMMIT_FRAME_TIMEOUT_MS);
    } else {
      setTimeout(finish, 0);
    }
  });
}

function actOne(action: AgentAction): Promise<AgentResult> {
  const run = actQueue.then(() => actNow(action));
  actQueue = run.catch(() => undefined);
  return run;
}

/** What `runOne` hands back: the result, plus what an `invoke` returned. */
type Ran = AgentResult & { readonly returned?: unknown; readonly typedAsKeys?: boolean };

/**
 * Runs one action and reports what changed around it.
 *
 * The fingerprints are taken of the described tree, not of the DOM: the same walk
 * that produced the snapshot, so "changed" means "something a screen reader would
 * now say differently" rather than "an attribute moved".
 */
async function actNow(action: AgentAction): Promise<AgentResult> {
  agentActionDepth += 1;
  const scope = document.body;
  const mutations = new MutationObserver(() => undefined);
  try {
    const before = fingerprint(scope);
    const focusBefore = focusedRef(scope);
    mutations.observe(scope, { subtree: true, childList: true, attributes: true, characterData: true });
    const ran = runOne(action);
    if (!ran.ok) {
      publishAgentAction(action, ran);
      return ran;
    }
    await afterCommit();
    flush();
    const mutated = mutations.takeRecords().length > 0;
    const changes = diffStates(before, fingerprint(scope), focusBefore, focusedRef(scope));
    const { returned, typedAsKeys, ...result } = ran;
    let full: AgentResult;
    if (typedAsKeys === true && changes.every((change) => change.change === "focus")) {
      full = {
        ...result,
        ok: false,
        reason: "read-only",
        message: "This field is read-only: neither typing nor its keys change it.",
        changes,
      };
    } else if (action.kind === "invoke") {
      // A component verb either changes something, answers something, or is
      // refused: `ok: true` with nothing to show would read as success.
      const answered = returned !== undefined && returned !== false;
      if (!answered && changes.length === 0 && !mutated) {
        full = {
          ...result,
          ok: false,
          reason: "no-effect",
          message: `${action.action} changed nothing; check its arguments against the published signature.`,
          changes,
        };
      } else {
        const value = answered ? serialized(returned) : undefined;
        full = { ...result, ...(value === undefined ? {} : { value }), changes };
      }
    } else {
      full = { ...result, changes };
    }
    publishAgentAction(action, full);
    return full;
  } finally {
    mutations.disconnect();
    agentActionDepth -= 1;
  }
}

/** What an `invoke` returned, as text: a string as it is, anything else as JSON. */
function serialized(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (value instanceof Promise || typeof value === "function") {
    return undefined;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** `args` as a list: a model that passes one value without the array means it as
 * the only argument, and spreading a string would hand the method its letters. */
function argsList(args: unknown): unknown[] {
  if (args === undefined || args === null) {
    return [];
  }
  return Array.isArray(args) ? [...(args as unknown[])] : [args];
}

const ISO_DATE = /^(-?\d{1,6})-(\d{2})-(\d{2})$/u;

/** One argument in the shape its method takes, or why it does not fit. */
function parseArg(type: AgentArgSpec, value: unknown): { value: unknown } | { expected: string } {
  if (typeof type !== "string") {
    return typeof value === "string" && type.includes(value)
      ? { value }
      : { expected: `one of ${type.map((option) => JSON.stringify(option)).join(", ")}` };
  }
  const base = type.endsWith("?") ? type.slice(0, -1) : type;
  switch (base) {
    case "string":
      return typeof value === "string" || typeof value === "number"
        ? { value: String(value) }
        : { expected: "a string" };
    case "number": {
      const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
      return typeof number === "number" && Number.isFinite(number) ? { value: number } : { expected: "a number" };
    }
    case "boolean":
      if (value === "true" || value === "false") {
        return { value: value === "true" };
      }
      return typeof value === "boolean" ? { value } : { expected: "true or false" };
    case "string[]":
      if (typeof value === "string") {
        return { value: [value] };
      }
      return Array.isArray(value) && value.every((item) => typeof item === "string")
        ? { value }
        : { expected: "a list of strings" };
    case "date": {
      const match = typeof value === "string" ? ISO_DATE.exec(value.trim()) : null;
      if (match !== null) {
        const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
        const days = [31, isLeapYear(date.year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][date.month - 1];
        if (days !== undefined && date.day >= 1 && date.day <= days) {
          return { value: date };
        }
      }
      return { expected: "an ISO date like 2027-03-14" };
    }
    default:
      return { value };
  }
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** The call's arguments in the published shape, or a message naming the signature. */
function parseArgs(
  name: string,
  spec: AgentActionSpec,
  given: readonly unknown[],
): { args: unknown[] } | { message: string } {
  const params = Object.entries(spec.args ?? {});
  const signature = signaturesOf({ component: "", api: { [name]: () => undefined }, specs: { [name]: spec } })[0];
  const required = params.filter(([, type]) => typeof type !== "string" || !type.endsWith("?")).length;
  if (given.length < required || given.length > params.length) {
    return {
      message: `${signature ?? name} takes ${String(required === params.length ? params.length : `${String(required)} to ${String(params.length)}`)} argument${params.length === 1 ? "" : "s"}, got ${String(given.length)}.`,
    };
  }
  const args: unknown[] = [];
  for (const [index, value] of given.entries()) {
    const param = params[index];
    if (param === undefined) {
      break;
    }
    const parsed = parseArg(param[1], value);
    if ("expected" in parsed) {
      return { message: `${signature ?? name}: ${param[0]} must be ${parsed.expected}, got ${JSON.stringify(value)}.` };
    }
    args.push(parsed.value);
  }
  return { args };
}

function runOne(action: AgentAction): Ran {
  if (action.kind === "press" && action.ref === undefined && action.target === undefined) {
    // Press without a target goes to whatever has focus, like a real keystroke.
    const active = document.activeElement;
    if (
      !(active instanceof Element) ||
      active === document.body ||
      active === document.documentElement
    ) {
      return { ok: false, reason: "nothing-focused", message: "Nothing has focus; name a target for the key." };
    }
    return pressOn(active, action.key);
  }
  const found = resolveActionTarget(action);
  if (!("element" in found)) {
    return { ok: false, ...found };
  }
  const element = found.element;
  const ref = refs.get(element);
  const withRef = (result: Ran): Ran => (ref === undefined ? result : { ...result, ref });
  // A person stays in the loop for a destructive change: the mark on the node says
  // what it does, and the caller has to pass `confirmed` on purpose.
  const confirm = confirmFor(element);
  if (confirm !== undefined && action.confirmed !== true) {
    return withRef({
      ok: false,
      reason: "confirmation-required",
      confirm,
      message: "A person must approve this; ask them, then act again with confirmed: true.",
    });
  }
  if (isDisabled(element)) {
    return withRef(disabledRefusal(element));
  }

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
        return withRef({ ok: false, reason: "not-focusable", message: "This node cannot take focus." });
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
        return withRef({
          ok: false,
          reason: "no-component",
          message: "No kit component owns this node; use click, press or type.",
        });
      }
      const name = action.action.split("(")[0]?.trim() ?? "";
      const method = info.api[name];
      if (typeof method !== "function") {
        const offered = signaturesOf(info);
        return withRef({
          ok: false,
          reason: "unknown-action",
          message:
            offered.length === 0
              ? `${info.component} publishes no actions; use click, press or type.`
              : `${info.component} offers ${offered.join("; ")}.`,
        });
      }
      const spec = info.specs?.[name];
      const parsed = spec === undefined ? { args: argsList(action.args) } : parseArgs(name, spec, argsList(action.args));
      if ("message" in parsed) {
        return withRef({ ok: false, reason: "invalid-args", message: parsed.message });
      }
      const approval = spec?.confirm?.(parsed.args, info.api);
      if (approval !== undefined && approval !== "" && action.confirmed !== true) {
        return withRef({
          ok: false,
          reason: "confirmation-required",
          confirm: approval,
          message: "A person must approve this; ask them, then act again with confirmed: true.",
        });
      }
      try {
        const returned = (method as (...args: unknown[]) => unknown)(...parsed.args);
        flush();
        return withRef({ ok: true, returned });
      } catch (error) {
        return withRef({
          ok: false,
          reason: "action-failed",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    case "type": {
      if (
        !(element instanceof HTMLInputElement) &&
        !(element instanceof HTMLTextAreaElement) &&
        !element.hasAttribute("contenteditable")
      ) {
        return withRef({
          ok: false,
          reason: "not-a-field",
          message: "Only a text field takes typed text; use press for keys or invoke for a component's value.",
        });
      }
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        if (element.readOnly) {
          // A segmented field (a date's month, a time's hour) is read-only to
          // the value setter and edited key by key, so typing is the keys a
          // person would press. A field nothing edits is refused after the fact.
          for (const key of action.text) {
            const pressed = pressOn(element, key);
            if (!pressed.ok) {
              return withRef(pressed);
            }
          }
          return withRef({ ok: true, typedAsKeys: true });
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
      return withRef({ ok: true, value: isSecret(element) ? redacted(action.text) : action.text });
    }
    default: {
      return withRef({ ok: false, reason: "unknown-action", message: "kind must be click, focus, press, type or invoke." });
    }
  }
}

/** What a person must approve before this step runs on this element: the
 * element's own mark, or what an invoked action's spec asks for these args. */
function confirmForStep(step: AgentAction, element: Element): string | undefined {
  const marked = confirmFor(element);
  if (marked !== undefined || step.kind !== "invoke") {
    return marked;
  }
  const info = componentInfoFor(element);
  const name = step.action.split("(")[0]?.trim() ?? "";
  const spec = info?.specs?.[name];
  if (info === undefined || spec?.confirm === undefined) {
    return undefined;
  }
  const parsed = parseArgs(name, spec, argsList(step.args));
  const approval = "args" in parsed ? spec.confirm(parsed.args, info.api) : undefined;
  return approval === "" ? undefined : approval;
}

/** A disabled refusal that says what is disabled, and by what when an
 * ancestor (a fieldset, a disabled group) is the reason. */
function disabledRefusal(element: Element): AgentResult {
  const name = accessibleName(element);
  const what = `${accessibleRole(element) ?? "element"}${name === "" ? "" : ` "${name}"`}`;
  const own = element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true";
  const by = own ? undefined : element.parentElement?.closest("[disabled], [aria-disabled=true]");
  const byName = by === null || by === undefined ? "" : accessibleName(by);
  return {
    ok: false,
    reason: "disabled",
    message:
      by === null || by === undefined
        ? `${what} is disabled.`
        : `${what} is disabled by its ${accessibleRole(by) ?? by.tagName.toLowerCase()}${byName === "" ? "" : ` "${byName}"`}.`,
  };
}

/** The tools this surface offers a model, as JSON Schema — the shape model APIs
 * and WebMCP take. `snapshot` and `query` read; `act` changes. */
export const agentTools = [
  {
    name: "snapshot",
    description:
      "Describes what is on screen: role, accessible name, text, ARIA state, a field's value, focus, and an `outline` when text is easier than the tree. A kit component's own node carries `component` and `actions`, the signatures `invoke` takes, such as `goTo(page: number)`. `keyshortcuts` names a node's keys, and `confirm` says a person must approve acting on it. Secret values read `[redacted]`. Hidden, inert and aria-hidden subtrees are left out.",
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
      "Does one thing, or a list of them in order, and answers after the UI has committed it with `changes`: what changed, as the state it left. A step names its node by `ref` from a snapshot or by `target` (its name or component), and asks for `click`, `focus`, `press` with a `key`, `type` with `text`, or `invoke` with an `action` from the node's `actions` and `args` in the signature's order. Stops at the first refusal with a `reason` and a `message`: `ambiguous` lists `candidates` to pick a ref from, `unknown-target` lists `suggestions`, `invalid-args` names the signature, and `no-effect` means the action changed nothing. A step on a node with `confirm` needs `confirmed: true`, which means a person approved it.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["click", "focus", "press", "type", "invoke"] },
        ref: { type: "string" },
        target: { type: "string" },
        key: { type: "string" },
        text: { type: "string" },
        action: { type: "string" },
        args: { type: "array", description: "Arguments in the signature order." },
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
              args: { type: "array", description: "Arguments in the signature order." },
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
    return disabledRefusal(element);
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

const modalityTrackers = /* @__PURE__ */ new WeakMap<Document, InputModalityTracker>();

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
  const domStops = [
    listen(within, "input", onDomEvent, true),
    listen(within, "change", onDomEvent, true),
    listen(within, "focusin", onDomEvent, true),
    listen(within, "focusout", onDomEvent, true),
  ];

  return () => {
    commitListeners.delete(onCommit);
    observer.disconnect();
    for (const stop of domStops) stop();
  };
}


/** Change kinds `undo` can take back by re-issuing the inverse gesture. */
const CLICK_INVERSE = /* @__PURE__ */ new Set<AgentChange["change"]>([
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

const historySinks = /* @__PURE__ */ new Set<HistorySink>();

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
   * What cannot be taken back is named in `skipped`, never silently dropped.
   * Settles once the UI has committed the restore, in turn with `act`. */
  undo(): Promise<AgentUndoReport>;
  subscribe(listener: (entry: AgentHistoryEntry) => void): () => void;
  clear(): void;
  dispose(): void;
}

/**
 * A journal of `act` calls. Unlike a snapshot registry, the record is the
 * change list `act` already computed — undo re-issues the inverse gesture
 * (a click toggles a checkable back, a host field gets its old value) and
 * reports what it could not restore. A component restores its value through
 * its `AgentContract`; a component value with no contract is reported as
 * `skipped`, not faked.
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
      const run = actQueue.then(async (): Promise<AgentUndoReport> => {
        for (let index = stored.length - 1; index >= 0; index -= 1) {
          const entry = stored[index];
          if (entry === undefined || !entry.undoable || entry.undone) {
            continue;
          }
          entry.undone = true;
          const report = undoEntry(entry);
          await afterCommit();
          flush();
          return report;
        }
        return { ok: false, reason: "nothing-to-undo", restored: [], skipped: [] };
      });
      actQueue = run.catch(() => undefined);
      return run;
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
  const confirm = element === undefined ? undefined : confirmForStep(step, element);
  const component = element === undefined ? undefined : componentInfoFor(element)?.component;
  const controller = typeof AbortController === "function" ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const decision = await Promise.race<boolean>([
      Promise.resolve(
        allow({
          action: step,
          ...(confirm !== undefined ? { confirm } : {}),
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
          ...(confirm !== undefined ? { confirm } : {}),
          ...(ref !== undefined ? { ref } : {}),
        },
      };
    }
    return {
      ok: true,
      step: confirm !== undefined ? { ...step, confirmed: true } : step,
    };
  } catch {
    return {
      ok: false,
      result: {
        ok: false,
        reason: "refused",
        ...(confirm !== undefined ? { confirm } : {}),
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

/** Forgets every ref and the memory of components that left the page. A host calls
 * this when it tears a page down; refs are also pruned on each snapshot, so this is
 * only needed to release the registry and to start a session clean. */
export function resetAgentRefs(): void {
  registry.clear();
  offPageRecords.length = 0;
}

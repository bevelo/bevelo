// Tabs for host markup: the host writes the tabs and panels, the kit supplies
// the pattern.
//
// The markup contract is three markers:
//
//   <div data-tabs>                       the root the behaviour attaches to
//     <div>                               the tablist (parent of the tabs; or
//                                          a data-tablist element if the host
//                                          wants to name it explicitly)
//       <button data-tab data-value="a">A</button>
//     </div>
//     <section data-tab-panel data-value="a">…</section>
//   </div>
//
// The selected value follows the component's rule: `value` makes the tabs
// controlled, `defaultValue` seeds the uncontrolled selection. The uncontrolled
// selection lives in the markup the behaviour already writes (aria-selected on
// the tabs), so nothing needs a second copy of it: a host that re-runs update()
// keeps whatever the user chose, and a host that passes a new `value` wins.
//
// Because the host owns the elements, every write is remembered per element and
// restored on dispose. That includes ids the layer generated, so tearing the
// behaviour down leaves the document as it was authored.
//
// @stable — follows semver.

import type { AttachContext, Attachable } from "../attaching";
import { createInstanceId } from "../id";

/** Axis of the tablist, and therefore which arrow keys move. */
export type AttachedTabsOrientation = "horizontal" | "vertical";

/** Whether moving focus also selects, or selection waits for Enter/Space. */
export type AttachedTabsActivationMode = "automatic" | "manual";

/** The props accepted by {@link attachedTabs} through `attach`. */
export interface AttachedTabsProps {
  /** The host's selected value. Present makes the tabs controlled. */
  readonly value?: string;
  /** The uncontrolled initial value, used when nothing is selected yet. */
  readonly defaultValue?: string;
  /** Axis of the tablist; defaults to horizontal. */
  readonly orientation?: AttachedTabsOrientation;
  /** Activation mode; defaults to automatic. */
  readonly activationMode?: AttachedTabsActivationMode;
  /** Reports the next value; the host owns what follows. */
  readonly onValueChange?: (value: string) => void;
}

/** The imperative surface returned by `attach(attachedTabs, …)`. */
export interface AttachedTabsApi {
  /** Selects a value exactly as clicking its tab would. Unknown or disabled
   * values are ignored. */
  select(value: string): void;
  /** The value the DOM currently reports as selected, if any. */
  value(): string | undefined;
  /** Re-reads the host markup and re-applies every attribute. */
  refresh(): void;
}

/** One tab, the panel it controls, and the values the pattern needs. */
interface TabEntry {
  readonly element: HTMLElement;
  readonly value: string;
  readonly panel: HTMLElement | undefined;
  readonly disabled: boolean;
}

/** Per-root bookkeeping: what was written (for restore) and where focus went. */
interface TabsState {
  readonly written: Map<Element, Map<string, string | null>>;
  /** The id prefix for generated ids; only used while the root has no id. */
  readonly prefix: string;
  /** The tab the user last focused or clicked, so the tab stop follows it. */
  lastFocused: HTMLElement | undefined;
}

/** Values of the attributes we write; undefined removes the attribute. */
type Attrs = Record<string, string | null | undefined>;

const states = new WeakMap<HTMLElement, TabsState>();

function isDisabled(element: HTMLElement): boolean {
  return (
    element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true"
  );
}

/** Writes attributes on one element, remembering the first previous value. */
function write(state: TabsState, element: Element, attrs: Attrs): void {
  let memory = state.written.get(element);
  if (!memory) {
    memory = new Map();
    state.written.set(element, memory);
  }
  for (const [name, next] of Object.entries(attrs)) {
    if (!memory.has(name)) {
      memory.set(name, element.hasAttribute(name) ? element.getAttribute(name) : null);
    }
    if (next === null || next === undefined) {
      element.removeAttribute(name);
    } else {
      element.setAttribute(name, next);
    }
  }
}

/** Puts every remembered attribute back and forgets the writes. */
function restore(state: TabsState): void {
  for (const [element, memory] of state.written) {
    for (const [name, previous] of memory) {
      if (previous === null) {
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, previous);
      }
    }
  }
  state.written.clear();
}

/**
 * Resolves the props the behaviour understands, with its own defaults.
 *
 * The layer's props are an open record, so each value is checked here; an
 * unknown orientation falls back instead of throwing, which is what a host
 * gets after a template typo.
 */
function resolveProps(context: AttachContext): {
  value: string | undefined;
  defaultValue: string;
  orientation: AttachedTabsOrientation;
  activationMode: AttachedTabsActivationMode;
  onValueChange: ((value: string) => void) | undefined;
} {
  const raw = context.props.peek();
  return {
    value: typeof raw.value === "string" ? raw.value : undefined,
    defaultValue: typeof raw.defaultValue === "string" ? raw.defaultValue : "",
    orientation: raw.orientation === "vertical" ? "vertical" : "horizontal",
    activationMode: raw.activationMode === "manual" ? "manual" : "automatic",
    onValueChange:
      typeof raw.onValueChange === "function"
        ? (raw.onValueChange as (value: string) => void)
        : undefined,
  };
}

/**
 * Reads the tabs and matches each to the panel with the same data-value.
 *
 * A panel is claimed by at most one tab: duplicate values are a host mistake,
 * and letting both tabs control one panel would make "hidden" flip on the wrong
 * element.
 */
function readEntries(context: AttachContext): TabEntry[] {
  const panels = context.parts("tab-panel");
  const claimed = new Set<HTMLElement>();
  return context.parts("tab").map((element) => {
    const value = element.getAttribute("data-value") ?? "";
    const panel = panels.find(
      (candidate) =>
        !claimed.has(candidate) && (candidate.getAttribute("data-value") ?? "") === value,
    );
    if (panel) {
      claimed.add(panel);
    }
    return { element, value, panel, disabled: isDisabled(element) };
  });
}

/**
 * The value the DOM should show as selected.
 *
 * Controlled tabs report exactly the host's value; an unknown or disabled value
 * selects nothing rather than quietly choosing another tab. Uncontrolled tabs
 * keep what the markup already says (that is the selection the layer wrote) and
 * fall back to `defaultValue`, then the first enabled tab.
 */
function activeOf(
  props: ReturnType<typeof resolveProps>,
  entries: readonly TabEntry[],
): string | undefined {
  const enabled = entries.filter((entry) => !entry.disabled);
  if (props.value !== undefined) {
    return enabled.find((entry) => entry.value === props.value)?.value;
  }
  const selected = enabled.find(
    (entry) => entry.element.getAttribute("aria-selected") === "true",
  );
  if (selected) {
    return selected.value;
  }
  const preferred = enabled.find((entry) => entry.value === props.defaultValue);
  return (preferred ?? enabled[0])?.value;
}

/** The element that carries tabindex=0: last focused, else selected, else the
 * first enabled tab. All-disabled tabs have no tab stop at all. */
function tabStopOf(
  state: TabsState,
  entries: readonly TabEntry[],
  active: string | undefined,
): HTMLElement | undefined {
  const enabled = entries.filter((entry) => !entry.disabled);
  if (enabled.length === 0) {
    return undefined;
  }
  const focused = state.lastFocused
    ? enabled.find((entry) => entry.element === state.lastFocused)
    : undefined;
  if (focused) {
    return focused.element;
  }
  const byActive = active === undefined
    ? undefined
    : enabled.find((entry) => entry.value === active);
  return (byActive ?? enabled[0])?.element;
}

/**
 * The tablist element: an explicit data-tablist when the host marked one, else
 * the shared parent of the tabs, else the root.
 *
 * Deriving it from the tabs rather than requiring another marker keeps the
 * markup contract to the three roles the spec names; data-tablist stays
 * available for a host whose tabs are not siblings.
 */
function tablistOf(
  root: HTMLElement,
  context: AttachContext,
  entries: readonly TabEntry[],
): HTMLElement | undefined {
  const explicit = context.part("tablist");
  if (explicit) {
    return explicit;
  }
  const first = entries[0]?.element.parentElement;
  if (first && entries.every((entry) => entry.element.parentElement === first)) {
    return first;
  }
  return entries.length > 0 ? root : undefined;
}

/** Reads the reading direction the element actually lays out in. */
function isRtl(element: HTMLElement): boolean {
  try {
    return element.matches(":dir(rtl)");
  } catch {
    return element.closest("[dir=rtl]") !== null;
  }
}

/** The tab an event target belongs to, or undefined when it is outside one. */
function tabAt(root: HTMLElement, target: EventTarget | null): HTMLElement | undefined {
  let node: Element | null = target instanceof Element ? target : null;
  while (node && node !== root) {
    if (node instanceof HTMLElement && node.hasAttribute("data-tab")) {
      return node;
    }
    node = node.parentElement;
  }
  return undefined;
}

/** Moves the roving tab stop (and focus) to one tab without touching selection. */
function moveFocus(
  state: TabsState,
  entries: readonly TabEntry[],
  target: TabEntry,
): void {
  state.lastFocused = target.element;
  for (const entry of entries) {
    write(state, entry.element, {
      tabindex: entry.element === target.element ? "0" : "-1",
    });
  }
  target.element.focus();
}

/** The state for a root, created by attach. */
function stateOf(root: HTMLElement): TabsState | undefined {
  return states.get(root);
}

/**
 * Reports a selection and, when the tabs are uncontrolled, applies it.
 *
 * Controlled tabs never write the selection: the host's next `update` is the
 * only thing that may change it, so the DOM cannot disagree with the prop.
 */
function activate(
  root: HTMLElement,
  context: AttachContext,
  state: TabsState,
  entry: TabEntry,
): void {
  if (entry.disabled) {
    return;
  }
  const props = resolveProps(context);
  const entries = readEntries(context);
  const active = activeOf(props, entries);
  if (props.value !== undefined) {
    if (active !== entry.value) {
      props.onValueChange?.(entry.value);
    }
    return;
  }
  if (active === entry.value) {
    state.lastFocused = entry.element;
    return;
  }
  state.lastFocused = entry.element;
  // Write the marker first: the uncontrolled selection is read back from the
  // markup, so render() needs the new selected tab to already say so.
  write(state, entry.element, { "aria-selected": "true", "data-state": "active" });
  // The forced value matters: the previous selection still says aria-selected
  // in the DOM, so reading the selection back would find the old tab first.
  render(root, context, entry.value);
  props.onValueChange?.(entry.value);
}

/** Selects a tab and makes it the tab stop, as a click would. */
function choose(root: HTMLElement, context: AttachContext, entry: TabEntry): void {
  const state = stateOf(root);
  if (!state) {
    return;
  }
  state.lastFocused = entry.element;
  activate(root, context, state, entry);
  // Even when nothing was reported (controlled tabs, or an already-selected
  // tab), a click still moves the tab stop to the pressed tab.
  render(root, context);
}

/**
 * Re-applies every attribute from the current props and the current markup.
 *
 * Exported through the definition's `update`; the layer runs it once after
 * attach and on every handle.update, which is also how a tab appended after
 * mount is discovered.
 */
function render(
  root: HTMLElement,
  context: AttachContext,
  forcedActive?: string,
): void {
  const state = stateOf(root);
  if (!state) {
    return;
  }
  const props = resolveProps(context);
  const entries = readEntries(context);
  const active = forcedActive !== undefined ? forcedActive : activeOf(props, entries);
  const prefix = root.id !== "" ? root.id : state.prefix;
  const stop = tabStopOf(state, entries, active);

  context.set("tabs", { "data-orientation": props.orientation });

  const tablist = tablistOf(root, context, entries);
  if (tablist) {
    write(state, tablist, {
      role: "tablist",
      "aria-orientation": props.orientation,
    });
  }

  entries.forEach((entry, index) => {
    const hostTabId = entry.element.getAttribute("id");
    const tabId = hostTabId ?? prefix + "-tab-" + index;
    const hostPanelId = entry.panel?.getAttribute("id") ?? null;
    const panelId = hostPanelId ?? prefix + "-panel-" + index;
    const selected = active !== undefined && entry.value === active;

    const tabAttrs: Attrs = {
      role: "tab",
      "aria-selected": selected ? "true" : "false",
      "aria-disabled": entry.disabled ? "true" : undefined,
      "data-state": selected ? "active" : "inactive",
      tabindex: stop === entry.element ? "0" : "-1",
      "aria-controls": entry.panel ? panelId : undefined,
    };
    if (!hostTabId) {
      tabAttrs.id = tabId;
    }
    write(state, entry.element, tabAttrs);

    if (!entry.panel) {
      return;
    }
    const panelAttrs: Attrs = {
      role: "tabpanel",
      "aria-labelledby": tabId,
      "data-state": selected ? "active" : "inactive",
      // hidden is the honest state for an inactive panel: it keeps its content
      // out of the accessibility tree and out of the tab order.
      hidden: selected ? undefined : "",
    };
    if (!hostPanelId) {
      panelAttrs.id = panelId;
    }
    write(state, entry.panel, panelAttrs);
  });
}

/**
 * Tabs behaviour for host markup. Pass it to `attach`:
 *
 *   const handle = attach(attachedTabs, { root, props: { defaultValue: "a" } });
 *   handle.update({ value: "b" });   // make it controlled
 *   handle.dispose();                // puts every attribute back
 */
export const attachedTabs: Attachable<AttachedTabsApi> = {
  attach(root, context) {
    const state: TabsState = {
      written: new Map(),
      // Host markup names its own ids when it can; otherwise the instance gets
      // one from the kit's counter (see core/src/id.ts).
      prefix: root.id !== "" ? root.id : createInstanceId("attached-tabs"),
      lastFocused: undefined,
    };
    states.set(root, state);

    const elementFor = (event: Event): TabEntry | undefined => {
      const tab = tabAt(root, event.target);
      if (!tab) {
        return undefined;
      }
      return readEntries(context).find((entry) => entry.element === tab);
    };

    const onClick = (event: Event): void => {
      const entry = elementFor(event);
      if (entry) {
        choose(root, context, entry);
      }
    };

    const onFocusIn = (event: Event): void => {
      const tab = tabAt(root, event.target);
      if (!tab) {
        return;
      }
      // A focused disabled tab is not a tab stop; leave the roving tabindex
      // where it was rather than making a dead control the way in.
      const entries = readEntries(context);
      const entry = entries.find((candidate) => candidate.element === tab);
      if (!entry || entry.disabled) {
        return;
      }
      state.lastFocused = entry.element;
      for (const candidate of entries) {
        write(state, candidate.element, {
          tabindex: candidate.element === entry.element ? "0" : "-1",
        });
      }
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) {
        return;
      }
      const tab = tabAt(root, event.target);
      if (!tab) {
        return;
      }
      const props = resolveProps(context);
      const entries = readEntries(context);
      const current = entries.find((entry) => entry.element === tab);
      if (!current || current.disabled) {
        return;
      }

      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        // In automatic mode the tab is already selected, so this is a no-op
        // rather than a second way to select.
        event.preventDefault();
        activate(root, context, state, current);
        render(root, context);
        return;
      }

      const enabled = entries.filter((entry) => !entry.disabled);
      const index = enabled.indexOf(current);
      if (index === -1) {
        return;
      }
      const horizontal = props.orientation === "horizontal";
      const rtl = horizontal && isRtl(tab);
      const forward = horizontal ? (rtl ? "ArrowLeft" : "ArrowRight") : "ArrowDown";
      const backward = horizontal ? (rtl ? "ArrowRight" : "ArrowLeft") : "ArrowUp";
      let target: TabEntry | undefined;
      if (event.key === forward) {
        // The tabs pattern wraps: from the last tab the next arrow returns to
        // the first, unlike the accordion which stops at the ends.
        target = enabled[(index + 1) % enabled.length];
      } else if (event.key === backward) {
        target = enabled[(index - 1 + enabled.length) % enabled.length];
      } else if (event.key === "Home") {
        target = enabled[0];
      } else if (event.key === "End") {
        target = enabled[enabled.length - 1];
      } else {
        return;
      }
      if (!target) {
        return;
      }
      event.preventDefault();
      moveFocus(state, entries, target);
      if (props.activationMode === "automatic") {
        activate(root, context, state, target);
        render(root, context);
      }
    };

    root.addEventListener("click", onClick);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("keydown", onKeyDown);

    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("keydown", onKeyDown);
      restore(state);
      states.delete(root);
    };
  },

  update(root, context) {
    render(root, context);
  },

  api(root, context) {
    return {
      select(value) {
        const state = stateOf(root);
        const entry = readEntries(context).find((candidate) => candidate.value === value);
        if (!state || !entry || entry.disabled) {
          return;
        }
        choose(root, context, entry);
      },
      value() {
        const selected = context
          .parts("tab")
          .find((element) => element.getAttribute("aria-selected") === "true");
        return selected ? (selected.getAttribute("data-value") ?? "") : undefined;
      },
      refresh() {
        render(root, context);
      },
    };
  },
};

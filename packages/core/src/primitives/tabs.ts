// Tabs, on the headless kernel.
//
// The selected value is a value, not an interaction mode: `value` (controlled)
// or `defaultValue` (uncontrolled) decides which tab is selected, and every
// gesture reports the next value through `onChange`. The primitive owns:
//
// - the selection: the controlled value and the uncontrolled copy, including
//   the rule that an uncontrolled tablist with a value naming nothing falls
//   back to its first enabled tab while a controlled one selects nothing (the
//   host's value is the answer, and quietly selecting another tab would hide the
//   mistake);
// - the roving tab stop: the tab the user last went to while it is still
//   reachable, else the selected tab, else the first enabled one, and none at
//   all while the whole tablist is disabled;
// - the movement model: arrows move (and, in automatic mode, select) with the
//   reading direction honoured for a horizontal tablist, Home/End go to the
//   ends, disabled tabs are skipped and the ends wrap — the APG tabs pattern as
//   written;
// - the activation direction (`data-activation-direction`): which way the newly
//   selected tab lies from the one it replaced, in the tablist's axis, "none"
//   before anything has been replaced and when the selection did not move;
// - the ids: `<prefix>-tab-<value>` and `<prefix>-panel-<value>`, from the
//   host's `id` or from a prefix generated at creation. `idSeed` is the
//   adapter's channel for a document-unique, render-stable prefix.
//
// It does **not** own focus: focusing an element is DOM and the kernel has none.
// The adapter that renders the tabs focuses the tab whose value is the new
// `focusValue()` after the primitive's key handler has run (the part's
// `data-part="tab"` and id are how it finds it).
//
// The indicator is a measurement, not a render: the primitive publishes the
// `indicator` part (a decoration inside the tablist, present only when the host
// opts in) and the adapter that owns the elements measures the selected tab and
// places it. Nothing here reads a box.
//
// Two deliberate choices:
//
// - `data-value` is not written on the tab and panel parts; the part state and
//   the generated ids are the machine-readable names. A host selects a tab with
//   `[data-part="tab"]` plus the id.
// - The generated prefix is allocated at creation even when the host passes
//   `id`, so an `id` that is later removed still leaves valid ids behind.
//
// Parts are addressed by item index (`part("tab", { index })`), which is what a
// composition surface with one part per item needs.
//
// @stable

import { inputDefaultPrevented, inputKeyStroke, preventInputDefault } from "../kernel/input";
import type { ReadingDirectionProbe } from "../kernel/input";
import {
  bindTabsIndicator,
  bindTabsList,
  bindTabsPanel,
  focusPressedTab,
  isLinkTab,
  pressOpensElsewhere,
  readTabsDirection,
  tabElementFor,
  tabHiddenByPage,
} from "../bindings/tabs-behavior";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { definePrimitive } from "../primitive";
import type { PrimitivePartContext } from "../primitive";
import { generateId } from "../id";
import type { AttrValue, Child } from "../description";

/** One tab and the panel it controls. */
export interface PrimitiveTabsItem {
  /** Identity of the tab; it is the selected value. */
  readonly value: string;
  /** The tab's text. */
  readonly label: string;
  /** A disabled tab cannot be selected or reached with the arrows. */
  readonly disabled?: boolean;
  /** Decorative content before the label, in the tab-icon slot. */
  readonly icon?: readonly Child[];
  /** The panel's content. The kernel only sees that it exists; the adapter renders it. */
  readonly content?: readonly Child[];
  /**
   * Keeps this item's panel mounted while it is inactive, hidden and inert, even when
   * `mountAllPanels` is off. Its tab keeps `aria-controls` pointing at it.
   */
  readonly keepMounted?: boolean;
}

/** Axis of the tablist, which decides which arrow keys move. */
export type PrimitiveTabsOrientation = "horizontal" | "vertical";

/** Whether moving focus also selects, or selection waits for Enter/Space. */
export type PrimitiveTabsActivationMode = "automatic" | "manual";

/**
 * Why the selection changed: a tab was pressed, the arrow keys moved it, or an
 * `api` call or controller changed it.
 */
export type PrimitiveTabsChangeReason = "item-press" | "list-navigation" | "imperative";

/** Which way the selected tab moved, the tablist's activation direction. */
export type PrimitiveTabsDirection = "none" | "left" | "right" | "up" | "down";

export type PrimitiveTabsOptions = {
  /** The host's selected value. A present value makes the tabs controlled. */
  value?: string;
  /** What is selected when the host does not control it. */
  defaultValue?: string;
  orientation?: PrimitiveTabsOrientation;
  activationMode?: PrimitiveTabsActivationMode;
  /**
   * Whether every panel stays mounted, with the inactive ones hidden.
   *
   * On by default because that is what the tabs pattern needs: a tab's
   * `aria-controls` has to name an element that exists. Off, a panel part for a
   * tab that is not selected is omitted and that tab drops its `aria-controls`
   * rather than pointing at nothing.
   */
  mountAllPanels?: boolean;
  /** Disables the whole tablist: no selection, no tab stop. */
  disabled?: boolean;
  /** The tabs, in render order. */
  items?: readonly PrimitiveTabsItem[];
  /** Id prefix for the tab and panel ids; a host-supplied id wins. */
  id?: string;
  /**
   * A stable, document-unique seed for the generated id prefix. The adapter
   * supplies it; a host never has to. It is not written on any element.
   */
  idSeed?: string;
  /** Accessible name of the tablist. */
  label?: string;
  /**
   * Publishes the `indicator` part: a decoration inside the tablist that the
   * adapter measures and places over the selected tab. Off by default because a
   * the extra element is opt-in.
   */
  indicator?: boolean;
  /** Adapter-owned probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /**
   * Reports the change before it applies, with cancellable details as the
   * second argument to `onChange`. Off, `onChange` gets the value alone, after
   * the change.
   */
  changeDetails?: boolean;
  /**
   * Binds each panel: the previous panel stays painted while it animates out
   * (`data-ending-style`), the next one animates in (`data-starting-style`),
   * and a panel is a tab stop only while nothing inside it can take focus.
   */
  bindPanels?: boolean;
  /** The arrow keys land on disabled tabs, which still never select. */
  focusableWhenDisabled?: boolean;
  /**
   * Writes the indicator's box as `--active-tab-*` variables with
   * `data-visible`, instead of its inline `left`, `top`, `width` and `height`.
   */
  indicatorVariables?: boolean;
  /** The indicator follows the tab under the pointer, back to the selected one when it leaves. */
  indicatorFollowHover?: boolean;
  /** Reports the next value; the host owns what follows. */
  onChange?: (value: string, details: ChangeDetails<PrimitiveTabsChangeReason>) => void;
};

export type PrimitiveTabsState = {
  /** The uncontrolled selection; written only while the host controls nothing. */
  uncontrolled: string;
  /** The value the user last went to, or "" when none. */
  focused: string;
  disabled: boolean;
  /** The direction of the last selection change. */
  direction: PrimitiveTabsDirection;
  /** The selection `direction` was computed against. */
  previous: string | undefined;
  /** Monotonic counter bumped when keyboard navigation moves focus to a tab. */
  focusRequest: number;
  /** The generated id prefix, allocated once at creation. */
  autoId: string;
  /** Panels still painted while they animate out, with `bindPanels`. */
  exiting: readonly string[];
  /** Whether the selection has changed since creation. */
  changed: boolean;
};

export type PrimitiveTabsApi = {
  /** The selected tab as the primitive currently renders it. */
  selectedValue(): string | undefined;
  /** Selects a tab, exactly as a click on it would. Unknown or disabled values
   * are ignored. */
  select(
    value: string,
    options?: {
      readonly rtl?: boolean;
      readonly reason?: PrimitiveTabsChangeReason;
      readonly event?: unknown;
    },
  ): void;
  /** A press on a tab: a click, or the click an arrow key gives a link tab. */
  press(value: string, event?: unknown): void;
  /** Selects a link tab by clicking it, so the browser follows the link. */
  navigate(el: HTMLElement, event: unknown, rtl: boolean): void;
  /** Hands the tab stop back to the selected tab, once focus leaves the tablist. */
  resetFocus(): void;
  /** A panel's exit finished. */
  panelSettled(value: string): void;
  /** Makes one tab the tab stop without selecting it. */
  setFocus(value: string, options?: { readonly keyboard?: boolean }): void;
  /** The value carrying the tab stop, or "" when the tablist has none. */
  focusValue(): string;
  /** The id the tab for `value` carries. */
  tabId(value: string): string;
  /** The id the panel for `value` carries. */
  panelId(value: string): string;
};

/** The items as an array, whether the host passed a list or nothing. */
function itemsOf(options: PrimitiveTabsOptions): readonly PrimitiveTabsItem[] {
  return options.items ?? [];
}

/**
 * The selected tab, or undefined when the host's controlled value names nothing
 * that can be selected.
 *
 * Uncontrolled tabs fall back to the first enabled tab when their own value
 * names nothing — an empty `defaultValue` should still land somewhere.
 * Controlled tabs do not: the host's value is the answer.
 */
function activeOf(
  options: PrimitiveTabsOptions,
  uncontrolled: string,
): string | undefined {
  const items = itemsOf(options);
  const wanted = options.value ?? uncontrolled;
  const match = items.find((item) => item.value === wanted && item.disabled !== true);
  if (match !== undefined) {
    return match.value;
  }
  if (options.value !== undefined) {
    return undefined;
  }
  return items.find((item) => item.disabled !== true)?.value;
}

/**
 * The tab that carries tabindex=0: the one the user last moved to while it is
 * still reachable, else the selected tab, else the first enabled tab. A tablist
 * whose selection is invalid still needs a way in; a disabled tablist has none.
 */
function tabStopOf(
  options: PrimitiveTabsOptions,
  focused: string,
  uncontrolled: string,
): string | undefined {
  if (options.disabled === true) {
    return undefined;
  }
  const enabled = itemsOf(options).filter((item) => item.disabled !== true);
  const active = activeOf(options, uncontrolled);
  const byFocus = itemsOf(options).find(
    (item) => item.value === focused && reachable(options, item),
  );
  const byActive = enabled.find((item) => item.value === active);
  return (byFocus ?? byActive ?? enabled[0])?.value;
}

/** The id prefix: the host's id when it gave one, the generated one otherwise. */
function prefixOf(state: PrimitiveTabsState, options: PrimitiveTabsOptions): string {
  const id = options.id ?? "";
  return id !== "" ? id : state.autoId;
}


/** The way `to` lies from `from`, in the axis the tablist uses. */
function activationDirection(
  options: PrimitiveTabsOptions,
  from: string | undefined,
  to: string | undefined,
  rtl: boolean,
): PrimitiveTabsDirection {
  if (from === undefined || to === undefined || from === to) {
    return "none";
  }
  const items = itemsOf(options);
  const fromIndex = items.findIndex((entry) => entry.value === from);
  const toIndex = items.findIndex((entry) => entry.value === to);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
    return "none";
  }
  const forward = toIndex > fromIndex;
  if ((options.orientation ?? "horizontal") === "vertical") {
    return forward ? "down" : "up";
  }
  // The tabs render in order; in RTL the same order runs the other way on
  // screen, so "right" is the direction the reading order grows in.
  return (rtl ? !forward : forward) ? "right" : "left";
}

/** The panels still exiting once the selection moves from `from` to `to`. */
function exitingAfter(
  exiting: readonly string[],
  from: string | undefined,
  to: string | undefined,
): readonly string[] {
  const kept = exiting.filter((value) => value !== to);
  return from !== undefined && from !== to && !kept.includes(from) ? [...kept, from] : kept;
}

/** Whether the tab can take the tab stop: enabled, or disabled but focusable. */
function reachable(options: PrimitiveTabsOptions, item: PrimitiveTabsItem): boolean {
  return item.disabled !== true || options.focusableWhenDisabled === true;
}

export const tabsPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveTabsOptions,
  PrimitiveTabsState,
  PrimitiveTabsApi
>({
  name: "tabs",
  defaults: {
    defaultValue: "",
    orientation: "horizontal",
    activationMode: "automatic",
    mountAllPanels: true,
    disabled: false,
    items: [],
    id: "",
    idSeed: "",
    label: "",
    indicator: false,
    changeDetails: false,
    bindPanels: false,
    focusableWhenDisabled: false,
    indicatorVariables: false,
    indicatorFollowHover: false,
  },
  options: {
    value: "value",
    defaultValue: "value",
    orientation: "string",
    activationMode: "string",
    mountAllPanels: "boolean",
    disabled: "boolean",
    items: "list",
    id: "id",
    idSeed: "id",
    label: "string",
    indicator: "boolean",
    changeDetails: "boolean",
    bindPanels: "boolean",
    focusableWhenDisabled: "boolean",
    indicatorVariables: "boolean",
    indicatorFollowHover: "boolean",
    directionForKey: "callback",
    onChange: "callback",
  },
  controlled: ["value"],
  state: (options) => {
    const uncontrolled = options.defaultValue ?? "";
    return {
      uncontrolled,
      focused: "",
      disabled: options.disabled === true,
      direction: "none",
      // The selection the first render shows is what `direction` compares
      // against, so the first change has a real origin to move from.
      previous: activeOf(options, uncontrolled),
      focusRequest: 0,
      autoId: generateId("tabs", options.idSeed),
      exiting: [],
      changed: false,
    };
  },
  sync: (options, state) => {
    const active = activeOf(options, state.uncontrolled);
    return {
      disabled: options.disabled === true,
      ...(active === state.previous
        ? {}
        : {
            previous: active,
            // A host-driven selection change has no gesture behind it, so the
            // reading direction defaults to left-to-right; a key gesture passes
            // its own through the api.
            direction: activationDirection(options, state.previous, active, false),
            changed: true,
            ...(options.bindPanels === true
              ? { exiting: exitingAfter(state.exiting, state.previous, active) }
              : {}),
          }),
    };
  },
  api: ({ get, set, options, emit }) => {
    const prefix = (): string => prefixOf(get(), options());

    // The arrow key that clicked a link tab, while that click runs.
    let navigation: { readonly event: unknown; readonly rtl: boolean } | undefined;

    const commit = (
      value: string,
      rtl: boolean,
      reason: PrimitiveTabsChangeReason,
      event: unknown,
    ): void => {
      const current = options();
      if (current.disabled === true) {
        return;
      }
      const item = itemsOf(current).find((entry) => entry.value === value);
      if (item === undefined || item.disabled === true) {
        return;
      }
      const state = get();
      const previous = activeOf(current, state.uncontrolled);
      const details = current.changeDetails === true;
      if (details && previous !== value) {
        const change = createDetails<PrimitiveTabsChangeReason>({
          reason,
          event: event as Event | undefined,
        });
        emit("onChange", value, change);
        if (change.canceled) {
          return;
        }
      }
      const patch: Partial<PrimitiveTabsState> = { focused: value };
      if (current.value === undefined) {
        // The uncontrolled copy is written only while the host does not control
        // the selection, so a controlled tablist never stores a value it will
        // not render.
        patch.uncontrolled = value;
      }
      if (previous !== value) {
        patch.previous = value;
        patch.direction = activationDirection(current, previous, value, rtl);
        patch.changed = true;
        if (current.bindPanels === true) {
          patch.exiting = exitingAfter(get().exiting, previous, value);
        }
      }
      set(patch);
      if (!details && previous !== value) {
        (emit as (name: "onChange", value: string) => void)("onChange", value);
      }
    };

    return {
      selectedValue() {
        return activeOf(options(), get().uncontrolled);
      },
      select(value, selectOptions) {
        commit(
          value,
          selectOptions?.rtl === true,
          selectOptions?.reason ?? "imperative",
          selectOptions?.event,
        );
      },
      press(value, event) {
        const current = options();
        const item = itemsOf(current).find((entry) => entry.value === value);
        if (current.disabled === true || item === undefined || item.disabled === true) {
          // A disabled link tab must not navigate either.
          if (event !== undefined) {
            preventInputDefault(event);
          }
          return;
        }
        if (navigation !== undefined) {
          commit(value, navigation.rtl, "list-navigation", navigation.event);
        } else {
          commit(value, false, "item-press", event);
        }
      },
      navigate(el, event, rtl) {
        navigation = { event, rtl };
        try {
          el.click();
        } finally {
          navigation = undefined;
        }
      },
      resetFocus() {
        if (get().focused !== "") {
          set({ focused: "" });
        }
      },
      panelSettled(value) {
        const { exiting } = get();
        if (exiting.includes(value)) {
          set({ exiting: exiting.filter((entry) => entry !== value) });
        }
      },
      setFocus(value, focusOptions) {
        const current = options();
        if (current.disabled === true) {
          return;
        }
        const item = itemsOf(current).find((entry) => entry.value === value);
        if (item === undefined || !reachable(current, item)) {
          return;
        }
        if (get().focused !== value || focusOptions?.keyboard === true) {
          set({
            focused: value,
            ...(focusOptions?.keyboard === true
              ? { focusRequest: get().focusRequest + 1 }
              : {}),
          });
        }
      },
      focusValue() {
        const state = get();
        return tabStopOf(options(), state.focused, state.uncontrolled) ?? "";
      },
      tabId(value) {
        return prefix() + "-tab-" + value;
      },
      panelId(value) {
        return prefix() + "-panel-" + value;
      },
    };
  },
  slots: (state, options) => {
    const items = itemsOf(options);
    const orientation = options.orientation ?? "horizontal";
    const activationMode = options.activationMode ?? "automatic";
    const mountAllPanels = options.mountAllPanels !== false;
    const prefix = prefixOf(state, options);

    const itemAt = (index: number | undefined): PrimitiveTabsItem | undefined =>
      index === undefined ? undefined : items[index];

    const selectedOf = (current: PrimitiveTabsState): string | undefined =>
      activeOf(options, current.uncontrolled);

    const stopOf = (current: PrimitiveTabsState): string | undefined =>
      tabStopOf(options, current.focused, current.uncontrolled);

    const rootState = (current: PrimitiveTabsState): Record<string, unknown> => ({
      orientation,
      activationMode,
      selected: selectedOf(current) ?? "",
      focusValue: stopOf(current) ?? "",
      direction: current.direction,
      disabled: current.disabled,
      mountAllPanels,
      indicator: options.indicator === true,
      prefix,
    });

    /** The root's attributes; the list carries the tablist role and the name. */
    const rootAttrs = (current: PrimitiveTabsState): Record<string, AttrValue> => ({
      "data-slot": "tabs",
      "data-orientation": orientation,
      "data-activation-direction": current.direction,
      "data-disabled": current.disabled ? "" : undefined,
    });

    const listAttrs = (current: PrimitiveTabsState): Record<string, AttrValue> => ({
      role: "tablist",
      "data-part": "list",
      "data-slot": "tabs-list",
      // The ARIA default is horizontal, so only the axis that needs saying is
      // written.
      "aria-orientation": orientation === "vertical" ? "vertical" : undefined,
      "aria-label": options.label || undefined,
      "data-orientation": orientation,
      "data-activation-direction": current.direction,
    });

    const tabState = (
      current: PrimitiveTabsState,
      item: PrimitiveTabsItem,
    ): Record<string, unknown> => {
      const selected = item.value === selectedOf(current);
      return {
        value: item.value,
        label: item.label,
        disabled: current.disabled || item.disabled === true,
        selected,
        state: selected ? "active" : "inactive",
        tabStop: stopOf(current) === item.value,
      };
    };

    const tabAttrs = (
      current: PrimitiveTabsState,
      item: PrimitiveTabsItem,
    ): Record<string, AttrValue> => {
      const selected = item.value === selectedOf(current);
      const disabled = current.disabled || item.disabled === true;
      return {
        type: "button",
        role: "tab",
        id: prefix + "-tab-" + item.value,
        // Written only when the panel is in the DOM: a reference that does not
        // resolve is a broken relationship, not a promise of one.
        "aria-controls":
          mountAllPanels || item.keepMounted === true || selected || current.exiting.includes(item.value)
            ? prefix + "-panel-" + item.value
            : undefined,
        // aria-selected is written for every tab: an explicit false is what the
        // pattern asks for.
        "aria-selected": selected ? "true" : "false",
        "aria-disabled": disabled ? "true" : undefined,
        "data-selected": selected ? "" : undefined,
        "data-disabled": disabled ? "" : undefined,
        "data-orientation": orientation,
        "data-activation-direction": current.direction,
        "data-part": "tab",
        "data-slot": "tabs-tab",
        tabindex: stopOf(current) === item.value ? 0 : -1,
      };
    };

    const tabListeners = (
      current: PrimitiveTabsState,
      item: PrimitiveTabsItem,
      ctx: PrimitivePartContext<
        PrimitiveTabsOptions,
        PrimitiveTabsState,
        PrimitiveTabsApi
      >,
    ) => {
      const idOf = (entry: PrimitiveTabsItem): string => prefix + "-tab-" + entry.value;
      return {
        click: (event: unknown) => {
          if (pressOpensElsewhere(event)) {
            return;
          }
          focusPressedTab(event);
          ctx.api.press(item.value, event);
        },
        focusout: (event: unknown) => {
          // Leaving the tablist hands the tab stop back to the selected tab, so
          // coming back lands there.
          const raw = event as { readonly relatedTarget?: unknown; readonly target?: unknown };
          const from = raw.target as { closest?: (selector: string) => unknown } | undefined;
          const list = from?.closest?.('[role="tablist"]') as { contains?: (node: unknown) => boolean } | null | undefined;
          if (list?.contains?.(raw.relatedTarget ?? null) !== true) {
            ctx.api.resetFocus();
          }
        },
        keydown: (event: unknown) => {
          const stroke = inputKeyStroke(event);
          // A handler that prevented the key keeps it, and a modified arrow is
          // the browser's.
          if (
            stroke === undefined ||
            inputDefaultPrevented(event) ||
            stroke.altKey ||
            stroke.ctrlKey ||
            stroke.metaKey ||
            stroke.shiftKey
          ) {
            return;
          }
          if (current.disabled || (item.disabled === true && options.focusableWhenDisabled !== true)) {
            return;
          }
          const key = stroke.key;
          if (key === "Enter" || key === " " || key === "Spacebar") {
            const el = tabElementFor(event, idOf(item));
            if (isLinkTab(el)) {
              // A link activates itself on Enter; Space needs the click.
              if (key !== "Enter") {
                preventInputDefault(event);
                el.click();
              }
              return;
            }
            // In manual mode this is the activation; in automatic mode the tab
            // is already selected, so the press is a no-op rather than a second
            // path.
            preventInputDefault(event);
            if (item.disabled !== true) {
              ctx.api.select(item.value, { reason: "item-press", event });
            }
            return;
          }
          // Tabs the page hides are out of the arrows' reach.
          const candidates = items.filter(
            (entry) =>
              entry === item ||
              (reachable(options, entry) && !tabHiddenByPage(tabElementFor(event, idOf(entry)))),
          );
          const index = candidates.indexOf(item);
          if (index === -1) {
            return;
          }
          const horizontal = orientation === "horizontal";
          // The key that means "the next tab" follows the reading direction.
          // The target is read from the event rather than the part, because a
          // delegated dispatcher may not preserve currentTarget.
          const direction = options.directionForKey?.(event) ?? readTabsDirection(event);
          const rtl = horizontal && direction === "rtl";
          const nextKey = horizontal ? (rtl ? "ArrowLeft" : "ArrowRight") : "ArrowDown";
          const previousKey = horizontal ? (rtl ? "ArrowRight" : "ArrowLeft") : "ArrowUp";
          let target: PrimitiveTabsItem | undefined;
          if (key === nextKey) {
            // The tabs pattern wraps: from the last tab the next arrow goes back
            // to the first, unlike the accordion where movement stops at the
            // ends.
            target = candidates[(index + 1) % candidates.length];
          } else if (key === previousKey) {
            target = candidates[(index - 1 + candidates.length) % candidates.length];
          } else if (key === "Home") {
            target = candidates[0];
          } else if (key === "End") {
            target = candidates[candidates.length - 1];
          } else {
            return;
          }
          if (target === undefined) {
            return;
          }
          preventInputDefault(event);
          // A move always makes the target the tab stop and asks the list
          // binding to focus it; in automatic mode it also selects.
          ctx.api.setFocus(target.value, { keyboard: true });
          if (activationMode !== "automatic" || target.disabled === true || target === item) {
            return;
          }
          // A link follows itself, so routers and history see the navigation.
          const el = tabElementFor(event, idOf(target));
          if (isLinkTab(el)) {
            ctx.api.navigate(el, event, rtl);
          } else {
            ctx.api.select(target.value, { rtl, reason: "list-navigation", event });
          }
        },
      };
    };

    const panelAttrs = (
      current: PrimitiveTabsState,
      item: PrimitiveTabsItem,
    ): Record<string, AttrValue> => {
      const selected = item.value === selectedOf(current);
      const exiting = current.exiting.includes(item.value);
      return {
        role: "tabpanel",
        "data-part": "panel",
        "data-slot": "tabs-panel",
        id: prefix + "-panel-" + item.value,
        "aria-labelledby": prefix + "-tab-" + item.value,
        // The panel is a focus destination of its own, per the pattern: content
        // without a focusable child would otherwise be unreachable.
        tabindex: 0,
        "data-selected": selected ? "" : undefined,
        "data-orientation": orientation,
        "data-activation-direction": current.direction,
        hidden: selected || exiting ? undefined : true,
      };
    };

    const panelState = (
      current: PrimitiveTabsState,
      item: PrimitiveTabsItem,
    ): Record<string, unknown> => {
      const selected = item.value === selectedOf(current);
      return {
        value: item.value,
        selected,
        state: selected ? "active" : "inactive",
        content: item.content ?? [],
      };
    };

    return {
      root: {
        tag: "div",
        state: rootState,
        attrs: rootAttrs,
      },
      list: {
        tag: "div",
        role: "tablist",
        state: rootState,
        attrs: listAttrs,
        bind: (el, ctx) => bindTabsList(el, ctx),
      },
      tab: {
        tag: "button",
        role: "tab",
        when: (_current, _options, address) => itemAt(address.index) !== undefined,
        selects: (current, _options, address) => {
          const item = itemAt(address.index);
          const selected = selectedOf(current);
          const stop = stopOf(current);
          return [
            item?.value,
            item?.label,
            item?.disabled,
            Boolean(item?.icon?.length),
            selected === item?.value,
            stop === item?.value,
            current.disabled,
            current.direction,
            orientation,
            mountAllPanels,
            item?.keepMounted,
            prefixOf(current, options),
            item === undefined ? false : current.exiting.includes(item.value),
            options.focusableWhenDisabled,
          ];
        },
        state: (current, _options, address) => {
          const item = itemAt(address.index);
          return item === undefined ? {} : tabState(current, item);
        },
        attrs: (current, _options, address) => {
          const item = itemAt(address.index);
          return item === undefined ? {} : tabAttrs(current, item);
        },
        on: (current, _options, ctx, address) => {
          const item = itemAt(address.index);
          return item === undefined ? {} : tabListeners(current, item, ctx);
        },
      },
      icon: {
        tag: "span",
        when: (_current, _options, address) => {
          const item = itemAt(address.index);
          return item !== undefined && item.icon !== undefined && item.icon.length > 0;
        },
        selects: (_current, _options, address) => {
          const item = itemAt(address.index);
          return [item?.value, item?.icon];
        },
        state: (_current, _options, address) => {
          const item = itemAt(address.index);
          return item === undefined ? {} : { value: item.value };
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "icon",
          "data-slot": "tabs-tab-icon",
          "aria-hidden": "true",
        }),
      },
      indicator: {
        tag: "span",
        role: "presentation",
        when: () => options.indicator === true,
        selects: (current: PrimitiveTabsState) => [
          selectedOf(current),
          current.direction,
          orientation,
        ],
        state: (current: PrimitiveTabsState) => ({
          selected: selectedOf(current) ?? "",
          orientation,
          direction: current.direction,
        }),
        attrs: (current: PrimitiveTabsState): Record<string, AttrValue> => ({
          // Decoration for the eye: the selected tab already carries
          // aria-selected, so the box must not be read.
          role: "presentation",
          "data-part": "indicator",
          "data-slot": "tabs-indicator",
          "data-orientation": orientation,
          "data-activation-direction": current.direction,
        }),
        bind: (el, ctx) => bindTabsIndicator(el, ctx),
      },
      panel: {
        tag: "div",
        role: "tabpanel",
        when: (current, _options, address) => {
          const item = itemAt(address.index);
          if (item === undefined) {
            return false;
          }
          return (
            mountAllPanels ||
            item.keepMounted === true ||
            item.value === selectedOf(current) ||
            current.exiting.includes(item.value)
          );
        },
        selects: (current, _options, address) => {
          const item = itemAt(address.index);
          const selected = selectedOf(current);
          return [
            item?.value,
            item?.content,
            selected === item?.value,
            current.direction,
            orientation,
            mountAllPanels,
            item?.keepMounted,
            prefixOf(current, options),
            item === undefined ? false : current.exiting.includes(item.value),
          ];
        },
        state: (current, _options, address) => {
          const item = itemAt(address.index);
          return item === undefined ? {} : panelState(current, item);
        },
        attrs: (current, _options, address) => {
          const item = itemAt(address.index);
          return item === undefined ? {} : panelAttrs(current, item);
        },
        bind: (el, ctx) => {
          if (ctx.options().bindPanels !== true) {
            return undefined;
          }
          const valueOf = (): string | undefined => {
            const index = ctx.address().index;
            return index === undefined ? undefined : itemsOf(ctx.options())[index]?.value;
          };
          return bindTabsPanel(el, {
            isSelected: () => {
              const value = valueOf();
              return value !== undefined && value === ctx.api.selectedValue();
            },
            isExiting: () => {
              const value = valueOf();
              return value !== undefined && ctx.get().exiting.includes(value);
            },
            hasChanged: () => ctx.get().changed,
            subscribe: ctx.subscribeFirst ?? ctx.subscribe,
            settled: () => {
              const value = valueOf();
              if (value !== undefined) {
                ctx.api.panelSettled(value);
              }
            },
          });
        },
      },
    };
  },
  agent: {
    // A composed Tabs renders no root element of its own, so the tablist is
    // where an agent finds it there.
    slot: ["root", "list"],
    actions: {
      select: { args: { value: "string" } },
    },
    contract: ({ api }) => ({
      state: () => api.selectedValue(),
      restore: (value) => {
        api.select(value);
        return true;
      },
    }),
  },
});

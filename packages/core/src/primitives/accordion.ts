// An accordion primitive: a list of disclosures sharing one open set and one
// roving tab stop.
//
// The open set is a *value*, not an interaction mode: `value` (controlled) or
// `defaultValue` (uncontrolled) decides what is open, and every gesture reports
// the next set through `onChange`. A machine per item does not fit, for two
// reasons: a machine's state is one value while an accordion holds a set, and an
// item's events mean the same thing whether it is open or closed, so there is no
// state-dependent event graph to write down. The guide's open/closed machine
// rule describes one disclosure; ./collapsible is that component, and both
// primitives read their maths from ../foundation/disclosure/open so the two
// cannot drift.
//
// What the primitive owns:
//
// - the open set: `openValues()` (normalised, first value only in single mode),
//   `isOpen(value)`, `toggle(value)`, the controlled `value` and the
//   uncontrolled copy, and the `onChange` report;
// - the tab stop: `focused` names the trigger the user last went to, and every
//   trigger writes its own tabindex from `focusValue()` — last focused, else an
//   open item, else the first enabled one, and nothing at all while the
//   accordion is disabled;
// - the movement model: `setFocus`, `stepFocus(±1)` and `edgeFocus`, which skip
//   disabled items and clamp at the ends instead of wrapping (an arrow moves
//   focus, it does not open anything);
// - the heading wrapper (`header`), whose tag is the clamped `headingLevel`.
//   Its tag is computed inside `slots()`, which is re-read on every `part()`
//   call, so a level that changes changes the tag;
// - the ids: `<prefix>-trigger-<value>` and `<prefix>-panel-<value>`, from the
//   host's `id` or from an id generated at creation. `idSeed` is the adapter's
//   channel for a document-unique, render-stable prefix.
//
// It does **not** own focus: focusing an element is DOM and the kernel has none.
// The adapter that renders the triggers focuses the one whose `data-value` is
// the new `focusValue()` after the primitive's key handler has run.
//
// Parts are addressed by item index (`part("trigger", { index })`). `root` is
// also published as `accordion`, the same element under the name the
// composition surface's `AccordionSurface` resolves.
//
// Three options change that model, each off by default: `arrowKeys: false`
// leaves every trigger in the tab order and the arrows to the page;
// `changeDetails` reports `(values, details)` with a `cancel()`; and
// `animatePanel` binds each panel so it stays while it animates out, writes
// `--accordion-panel-height`, reports `onOpenChangeComplete` and opens on a
// find in page match (`hiddenUntilFound`).
//
// Two deliberate limits:
//
// - Horizontal/RTL movement does not exist: an accordion is a vertical stack, so
//   only ArrowUp/ArrowDown move.
// - `aria-controls` is written only while the panel it names is in the DOM
//   (open, or closed with `keepMounted`); a dangling id reference is worse than
//   none.
//
// @stable

import { bindDisclosurePanel } from "../bindings/disclosure-panel";
import { bindRovingGroup } from "../bindings/roving-dom";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { generateId } from "../id";
import type { AttrValue, Child } from "../description";
import {
  normalizeOpenSet,
  openState,
  toggleOpenSet,
} from "../foundation/disclosure/open";

/** One disclosure in the accordion. */
export interface PrimitiveAccordionItem {
  /** Identity of the item; it is the value the open set carries. */
  readonly value: string;
  /** The trigger's text. */
  readonly label: string;
  /** A disabled item cannot be opened, closed or reached with the arrows. */
  readonly disabled?: boolean;
  /** The panel's content. The kernel only sees that it exists; the adapter renders it. */
  readonly content?: readonly Child[];
}

/**
 * Why an item opened or closed: its trigger was pressed, find in page matched
 * text in its closed panel, or the host's controller asked.
 */
export type AccordionChangeReason = "trigger-press" | "find-in-page" | "imperative";

/** `single` keeps one item open at a time; `multiple` keeps a set. */
export type PrimitiveAccordionType = "single" | "multiple";

export type PrimitiveAccordionOptions = {
  /** The host's open set. A present value makes the accordion controlled. */
  value?: readonly string[];
  /** What is open when the host does not control it. */
  defaultValue?: readonly string[];
  /** Whether several items may be open at once. */
  type?: PrimitiveAccordionType;
  /** In single mode, whether the open item may be closed again. */
  collapsible?: boolean;
  /** Disables every trigger at once. */
  disabled?: boolean;
  /** Heading level around each trigger, clamped to 1..6. */
  headingLevel?: number;
  /** Keeps a closed panel in the DOM, marked `hidden`, for CSS animation. */
  keepMounted?: boolean;
  /**
   * Keeps closed panels in the DOM as `hidden="until-found"`, so find in page
   * can match their text and open them.
   */
  hiddenUntilFound?: boolean;
  /**
   * Whether the arrow keys, Home and End move focus between triggers, with one
   * trigger in the tab order. Off, every trigger is a tab stop and the arrows
   * are left to the page. @defaultValue true
   */
  arrowKeys?: boolean;
  /**
   * Passes cancellable details with each change report: the change callback
   * gets `(value, details)`, and `details.cancel()` keeps the current value.
   * @defaultValue false
   */
  changeDetails?: boolean;
  /**
   * Binds each panel: it stays painted while it animates out, writes its size
   * variables, reports `onOpenChangeComplete`, opens on a find in page match
   * and hands focus to its trigger when it closes around it.
   * @defaultValue false
   */
  animatePanel?: boolean;
  /** The disclosures, in render order. */
  items?: readonly PrimitiveAccordionItem[];
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /**
   * A stable, document-unique seed for the generated ids. The adapter supplies
   * it; a host never has to. It is not written on any element.
   */
  idSeed?: string;
  /**
   * Reports the next open set; the host owns what follows. `details.cancel()`
   * keeps the current one.
   */
  onChange?: (values: string[], details: ChangeDetails<AccordionChangeReason>) => void;
  /** Reports that an item's panel finished opening or closing, after any animation. */
  onOpenChangeComplete?: (value: string, open: boolean) => void;
};

export type PrimitiveAccordionState = {
  /** The host's open set, when it controls the accordion. */
  value: readonly string[] | undefined;
  /** The uncontrolled copy of the open set. */
  open: readonly string[];
  /** The item the user last moved to, or "" when none. */
  focused: string;
  /** Monotonic counter bumped when keyboard navigation moves trigger focus. */
  focusRequest: number;
  disabled: boolean;
  /** The generated id prefix, allocated once at creation. */
  autoId: string;
  /** The closed items whose panels are still painted, animating out. */
  exiting: readonly string[];
};

export type PrimitiveAccordionApi = {
  /** The open set, normalised, as the accordion renders it. */
  openValues(): string[];
  /** Whether one item is open right now. */
  isOpen(value: string): boolean;
  /** Opens or closes one item, exactly as a click on its trigger would. */
  toggle(value: string, event?: Event, reason?: AccordionChangeReason): void;
  /** Opens one item for a find in page match, unless the host cancels. */
  reveal(value: string, event?: Event): void;
  /** How an item's panel shows when it opens: with the page, at once, or animated. */
  panelOpening(value: string): "mount" | "instant" | "animate";
  /** Keeps an item's closed panel painted while it animates out, or lets it go. */
  panelExiting(value: string, exiting: boolean): void;
  /** An item's panel finished opening or closing. */
  panelSettled(value: string, open: boolean): void;
  /** Makes one trigger the tab stop without opening it. */
  setFocus(value: string): void;
  /** Moves the tab stop one enabled trigger forward or back; clamps at the ends. */
  stepFocus(delta: 1 | -1): void;
  /** Moves the tab stop to the first or last enabled trigger. */
  edgeFocus(to: "first" | "last"): void;
  /** The value carrying the tab stop, or "" when the accordion has none. */
  focusValue(): string;
};

/**
 * The heading tag around a trigger, clamped instead of trusted: `<h7>` is not an
 * element, and an out-of-range level would silently produce a plain wrapper with
 * no heading semantics.
 */
function headingTag(level: number | undefined): string {
  const given = level ?? 3;
  const whole = Number.isFinite(given) ? Math.floor(given) : 3;
  return "h" + String(Math.min(6, Math.max(1, whole)));
}

/** The items that can take the tab stop, in render order. */
function enabledItems(
  items: readonly PrimitiveAccordionItem[],
  accordionDisabled: boolean,
): PrimitiveAccordionItem[] {
  if (accordionDisabled) {
    return [];
  }
  return items.filter((item) => item.disabled !== true);
}

/**
 * The trigger that carries tabindex=0: the one the user last went to while it is
 * still reachable, then an open item (the thing a keyboard user is most likely
 * to want), then the first enabled one. A closed accordion still needs a way in.
 */
function tabStopOf(
  enabled: readonly PrimitiveAccordionItem[],
  open: readonly string[],
  focused: string,
): string | undefined {
  const byFocus = enabled.find((item) => item.value === focused);
  const byOpen = enabled.find((item) => open.includes(item.value));
  return (byFocus ?? byOpen ?? enabled[0])?.value;
}

function itemAt(
  items: readonly PrimitiveAccordionItem[],
  index: number | undefined,
): PrimitiveAccordionItem | undefined {
  return index === undefined ? undefined : items[index];
}

/** The generated id prefix for one instance; see ./collapsible for the rule. */
function generatedId(options: PrimitiveAccordionOptions, name: string): string {
  return generateId(name, options.idSeed);
}

/** The id prefix the trigger and panel ids are built from. */
function prefixOf(
  state: PrimitiveAccordionState,
  options: PrimitiveAccordionOptions,
): string {
  return options.id !== undefined && options.id !== "" ? options.id : state.autoId;
}

export const accordionPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveAccordionOptions,
  PrimitiveAccordionState,
  PrimitiveAccordionApi
>({
  name: "accordion",
  defaults: {
    defaultValue: [],
    type: "single",
    collapsible: true,
    disabled: false,
    headingLevel: 3,
    keepMounted: false,
    items: [],
    id: "",
  },
  options: {
    value: "value",
    defaultValue: "value",
    type: "string",
    collapsible: "boolean",
    disabled: "boolean",
    headingLevel: "number",
    keepMounted: "boolean",
    hiddenUntilFound: "boolean",
    arrowKeys: "boolean",
    changeDetails: "boolean",
    animatePanel: "boolean",
    items: "value",
    id: "id",
    idSeed: "id",
    onChange: "callback",
    onOpenChangeComplete: "callback",
  },
  controlled: ["value"],
  state: (options) => ({
    value: options.value,
    open: normalizeOpenSet(options.defaultValue ?? [], options.type ?? "single"),
    focused: "",
    focusRequest: 0,
    disabled: options.disabled === true,
    autoId: generatedId(options, "accordion"),
    exiting: [],
  }),
  sync: (options) => ({ disabled: options.disabled === true }),
  api: ({ get, set, options, emit }) => {
    const typeOf = (): PrimitiveAccordionType => options().type ?? "single";
    const openNow = (): string[] =>
      [...normalizeOpenSet(get().value ?? get().open, typeOf())];
    const enabled = (): PrimitiveAccordionItem[] =>
      enabledItems(options().items ?? [], options().disabled === true);
    const focusValue = (): string =>
      tabStopOf(enabled(), openNow(), get().focused) ?? "";

    const setFocus = (value: string, keyboard = false): void => {
      const current = get();
      if (current.focused !== value || keyboard) {
        set({
          focused: value,
          ...(keyboard ? { focusRequest: current.focusRequest + 1 } : {}),
        });
      }
    };

    // Why each item opened, until its panel settles. An item open from the
    // first paint or by the host's value is not here, and shows at once.
    const openedBy = new Map<string, AccordionChangeReason>();

    const toggleItem = (
      item: PrimitiveAccordionItem,
      event?: Event,
      reason: AccordionChangeReason = "trigger-press",
    ): void => {
      const current = options();
      if (reason === "trigger-press" && (current.disabled === true || item.disabled === true)) {
        return;
      }
      const type = current.type ?? "single";
      const open = openNow();
      const next = [
        ...toggleOpenSet(open, item.value, {
          type,
          collapsible: current.collapsible !== false,
        }),
      ];
      // The only no-change answer is a single, non-collapsible group asked to
      // close its open item: it refuses without a report or a focus move.
      const changed =
        next.length !== open.length ||
        next.some((entry, index) => entry !== open[index]);
      if (!changed) {
        return;
      }
      if (current.changeDetails === true) {
        const details = createDetails<AccordionChangeReason>({ reason, event });
        emit("onChange", next, details);
        if (details.canceled) {
          return;
        }
      } else {
        (emit as (name: "onChange", values: string[]) => void)("onChange", next);
      }
      for (const value of next) {
        if (!open.includes(value)) {
          openedBy.set(value, reason);
        }
      }
      // A press makes the trigger the tab stop, as pointer focus does.
      const patch: Partial<PrimitiveAccordionState> = { focused: item.value };
      if (get().value === undefined) {
        // The uncontrolled copy is written only while the host does not control
        // the set, so a controlled accordion never stores a value it will not
        // render.
        patch.open = next;
      }
      set(patch);
    };

    return {
      openValues() {
        return openNow();
      },
      isOpen(value) {
        return openNow().includes(value);
      },
      toggle(value, event, reason) {
        const item = (options().items ?? []).find((entry) => entry.value === value);
        if (item !== undefined) {
          toggleItem(item, event, reason);
        }
      },
      reveal(value, event) {
        const item = (options().items ?? []).find((entry) => entry.value === value);
        if (item !== undefined && !openNow().includes(value)) {
          toggleItem(item, event, "find-in-page");
        }
      },
      panelOpening(value) {
        const reason = openedBy.get(value);
        return reason === undefined ? "mount" : reason === "find-in-page" ? "instant" : "animate";
      },
      panelExiting(value, exiting) {
        const list = get().exiting;
        if (list.includes(value) === exiting) {
          return;
        }
        set({ exiting: exiting ? [...list, value] : list.filter((entry) => entry !== value) });
      },
      panelSettled(value, open) {
        openedBy.delete(value);
        emit("onOpenChangeComplete", value, open);
      },
      setFocus,
      stepFocus(delta) {
        const list = enabled();
        if (list.length === 0) {
          return;
        }
        const index = list.findIndex((item) => item.value === focusValue());
        const target =
          index === -1
            ? delta > 0
              ? list[0]
              : list[list.length - 1]
            : list[index + delta];
        if (target !== undefined) {
          setFocus(target.value, true);
        }
      },
      edgeFocus(to) {
        const list = enabled();
        const target = to === "first" ? list[0] : list[list.length - 1];
        if (target !== undefined) {
          setFocus(target.value, true);
        }
      },
      focusValue,
    };
  },
  slots: (_state, options) => {
    const items = options.items ?? [];
    const type = options.type ?? "single";
    const hiddenUntilFound = options.hiddenUntilFound === true;
    const keepMounted = options.keepMounted === true || hiddenUntilFound;
    const arrowKeys = options.arrowKeys !== false;
    const collapsible = options.collapsible !== false;
    const level = headingTag(options.headingLevel);

    const openSet = (current: PrimitiveAccordionState): string[] =>
      [...normalizeOpenSet(current.value ?? current.open, type)];

    const rowDisabled = (
      current: PrimitiveAccordionState,
      item: PrimitiveAccordionItem,
    ): boolean => current.disabled || item.disabled === true;

    const tabStop = (current: PrimitiveAccordionState): string | undefined =>
      tabStopOf(enabledItems(items, current.disabled), openSet(current), current.focused);

    const itemState = (
      current: PrimitiveAccordionState,
      item: PrimitiveAccordionItem,
    ): Record<string, unknown> => {
      const isOpen = openSet(current).includes(item.value);
      return {
        value: item.value,
        label: item.label,
        open: isOpen,
        state: openState(isOpen),
        disabled: rowDisabled(current, item),
        index: items.indexOf(item),
      };
    };

    /** Open and closed, as data attributes a stylesheet selects. */
    const openAttrs = (isOpen: boolean): Record<string, AttrValue> => ({
      "data-state": openState(isOpen),
      "data-open": isOpen ? "" : undefined,
      "data-closed": isOpen ? undefined : "",
    });

    /** Whether the trigger refuses presses: disabled, or the open item of a group that can't close it. */
    const triggerRefuses = (current: PrimitiveAccordionState, item: PrimitiveAccordionItem): boolean =>
      rowDisabled(current, item) ||
      (type === "single" && !collapsible && openSet(current).includes(item.value));

    /** The accordion's own box; shared by `root` and its `accordion` alias. */
    const rootAttrs = (
      current: PrimitiveAccordionState,
    ): Record<string, AttrValue> => ({
      "data-slot": "accordion",
      "data-part": "accordion",
      // An accordion is a vertical stack: the arrows are Up/Down and the
      // attribute is what a stylesheet switches its gaps on. There is no
      // orientation option because a horizontal accordion is a carousel.
      "data-orientation": "vertical",
      "data-type": type,
      "data-disabled": current.disabled ? "" : undefined,
    });

    const rootState = (
      current: PrimitiveAccordionState,
    ): Record<string, unknown> => ({
      open: openSet(current),
      focusValue: tabStop(current) ?? "",
      type,
      disabled: current.disabled,
    });

    /** The heading the trigger sits in: a wrapper, never the panel's label. */
    const header: SlotDefinition<
      PrimitiveAccordionOptions,
      PrimitiveAccordionState,
      PrimitiveAccordionApi
    > = {
      tag: level,
      when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
      state: (current, _options, at) => {
        const item = itemAt(items, at.index);
        return item === undefined ? { level } : { ...itemState(current, item), level };
      },
      attrs: (current, _options, at): Record<string, AttrValue> => {
        const item = itemAt(items, at.index);
        return {
          "data-slot": "accordion-header",
          ...(item === undefined ? {} : openAttrs(openSet(current).includes(item.value))),
        };
      },
    };

    return {
      root: {
        tag: "div",
        state: rootState,
        attrs: rootAttrs,
        bind: (el, ctx) =>
          bindRovingGroup(el, ctx, {
            selector: '[data-part="trigger"]',
            targetValue: (_s, api) => api.focusValue(),
            focusRequest: (s) => s.focusRequest,
          }),
      },
      // The same element under the name the exported `AccordionSurface`
      // resolves to.
      accordion: {
        tag: "div",
        state: rootState,
        attrs: rootAttrs,
      },
      item: {
        tag: "div",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          return item === undefined ? {} : itemState(current, item);
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const isOpen = openSet(current).includes(item.value);
          return {
            "data-slot": "accordion-item",
            "data-part": "item",
            "data-value": item.value,
            "data-index": items.indexOf(item),
            ...openAttrs(isOpen),
            "data-disabled": rowDisabled(current, item) ? "" : undefined,
          };
        },
      },
      header,
      trigger: {
        tag: "button",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          return {
            ...itemState(current, item),
            tabStop: arrowKeys ? tabStop(current) === item.value : !rowDisabled(current, item),
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const isOpen = openSet(current).includes(item.value);
          const disabled = rowDisabled(current, item);
          const prefix = prefixOf(current, options);
          return {
            type: "button",
            "data-slot": "accordion-trigger",
            "data-part": "trigger",
            id: prefix + "-trigger-" + item.value,
            "aria-expanded": isOpen ? "true" : "false",
            // Only while the panel it names exists; `keepMounted` keeps the
            // panel mounted, so it keeps the attribute.
            "aria-controls":
              isOpen || keepMounted || current.exiting.includes(item.value)
                ? prefix + "-panel-" + item.value
                : undefined,
            "aria-disabled": triggerRefuses(current, item) ? "true" : undefined,
            ...openAttrs(isOpen),
            "data-disabled": disabled ? "" : undefined,
            "data-value": item.value,
            "data-index": items.indexOf(item),
            tabindex: arrowKeys ? (tabStop(current) === item.value ? 0 : -1) : undefined,
          };
        },
        on: (current, _options, ctx, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const list = enabledItems(items, current.disabled);
          return {
            click: (event) => {
              const el = event.currentTarget as HTMLElement | null;
              // Safari doesn't focus a button on click, so the next Tab would
              // start from the page.
              if (el !== null && el.ownerDocument.activeElement !== el) {
                el.focus({ preventScroll: true });
              }
              ctx.api.toggle(item.value, event);
            },
            keydown: (event) => {
              if (rowDisabled(current, item)) {
                return;
              }
              const key = inputKey(event);
              if (key === "Enter" || key === " " || key === "Spacebar") {
                // A native button turns Enter and Space into a click;
                // preventing the default is what stops the same press toggling
                // twice.
                preventInputDefault(event);
                ctx.api.toggle(item.value, event as Event);
                return;
              }
              if (!arrowKeys) {
                return;
              }
              const index = list.findIndex((entry) => entry.value === item.value);
              if (index === -1) {
                return;
              }
              let target: PrimitiveAccordionItem | undefined;
              if (key === "ArrowDown") {
                target = list[index + 1];
              } else if (key === "ArrowUp") {
                target = list[index - 1];
              } else if (key === "Home") {
                target = list[0];
              } else if (key === "End") {
                target = list[list.length - 1];
              } else {
                return;
              }
              // Movement clamps at the ends instead of wrapping, and a clamped
              // key is not claimed: no preventDefault, so the adapter does not
              // move focus either.
              if (target === undefined) {
                return;
              }
              preventInputDefault(event);
              (ctx.api.setFocus as (value: string, keyboard?: boolean) => void)(target.value, true);
            },
          };
        },
        // A trigger rendered as another element still has to be a button.
        bind: (el) => {
          if (el.tagName === "BUTTON") {
            return;
          }
          if (!el.hasAttribute("role")) {
            el.setAttribute("role", "button");
          }
          if (!arrowKeys && !el.matches("a[href]") && !el.hasAttribute("tabindex")) {
            el.setAttribute("tabindex", "0");
          }
        },
      },
      panel: {
        tag: "div",
        role: "region",
        when: (current, _options, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return false;
          }
          return openSet(current).includes(item.value) || keepMounted || current.exiting.includes(item.value);
        },
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          return {
            ...itemState(current, item),
            content: item.content ?? [],
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const isOpen = openSet(current).includes(item.value);
          const shown = isOpen || current.exiting.includes(item.value);
          const prefix = prefixOf(current, options);
          return {
            "data-slot": "accordion-panel",
            "data-part": "panel",
            id: prefix + "-panel-" + item.value,
            role: "region",
            "aria-labelledby": prefix + "-trigger-" + item.value,
            ...openAttrs(isOpen),
            "data-value": item.value,
            "data-index": items.indexOf(item),
            hidden: shown ? undefined : hiddenUntilFound ? "until-found" : true,
          };
        },
        bind: (el, ctx) => {
          const valueOf = (): string | undefined => itemAt(ctx.options().items ?? [], ctx.address().index)?.value;
          const prefix = (): string => prefixOf(ctx.get(), ctx.options());
          const value = valueOf();
          if (value === undefined || ctx.options().animatePanel !== true) {
            return undefined;
          }
          return bindDisclosurePanel(el, {
            sizeVariable: "--accordion-panel",
            isOpen: () => ctx.api.isOpen(valueOf() ?? value),
            isFindable: () => ctx.options().hiddenUntilFound === true,
            opening: () => ctx.api.panelOpening(valueOf() ?? value),
            reveal: (event) => ctx.api.reveal(valueOf() ?? value, event),
            trigger: () => el.ownerDocument.getElementById(prefix() + "-trigger-" + (valueOf() ?? value)),
            subscribe: ctx.subscribeFirst ?? ctx.subscribe,
            setExiting: (exiting) => ctx.api.panelExiting(valueOf() ?? value, exiting),
            settled: (open) => ctx.api.panelSettled(valueOf() ?? value, open),
          });
        },
      },
    };
  },
  agent: {
    actions: {
      toggle: { args: { value: "string" } },
    },
  },
});

// An accordion primitive: a list of disclosures sharing one open set and one
// roving tab stop.
//
// The open set is a *value*, not an interaction mode: `value` (controlled) or
// `defaultValue` (uncontrolled) decides what is open, and every gesture reports
// the next set through `onChange` (the older `onValueChange` is folded by the
// kernel). A machine per item was the alternative and it was rejected twice
// over: a machine's state is one value while an accordion holds a set, and an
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
// also published as `accordion` — the same element, the component's own name for
// it — so the composition surface's `AccordionSurface` still resolves.
//
// Divergences from the view-based component, both deliberate and documented:
//
// - Horizontal/RTL movement does not exist: an accordion is a vertical stack, so
//   only ArrowUp/ArrowDown move.
// - `aria-controls` is written only while the panel it names is in the DOM
//   (open, or closed with `keepMounted`), which is the rule the view-based
//   component follows; a dangling reference is worse than none.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindRovingGroup } from "../bindings/roving-dom";
import { inputKey, preventInputDefault } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { SlotDefinition } from "../primitive";
import { createIdSequence, createInstanceId } from "../id";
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
  /** The disclosures, in render order. */
  items?: readonly PrimitiveAccordionItem[];
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /**
   * A stable, document-unique seed for the generated ids. The adapter supplies
   * it; a host never has to. It is not written on any element.
   */
  idSeed?: string;
  /** Reports the next open set; the host owns what follows. */
  onChange?: (values: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (values: string[]) => void;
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
};

export type PrimitiveAccordionApi = {
  /** The open set, normalised, as the accordion renders it. */
  openValues(): string[];
  /** Whether one item is open right now. */
  isOpen(value: string): boolean;
  /** Opens or closes one item, exactly as a click on its trigger would. */
  toggle(value: string): void;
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
  const seed = options.idSeed;
  if (seed !== undefined && seed !== "") {
    return createIdSequence(seed).next(name);
  }
  return createInstanceId(name);
}

/** The id prefix the trigger and panel ids are built from. */
function prefixOf(
  state: PrimitiveAccordionState,
  options: PrimitiveAccordionOptions,
): string {
  return options.id !== undefined && options.id !== "" ? options.id : state.autoId;
}

export const accordionPrimitive = definePrimitive<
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
    items: "value",
    id: "id",
    idSeed: "id",
    onChange: "callback",
    onValueChange: "callback",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    value: options.value,
    open: normalizeOpenSet(options.defaultValue ?? [], options.type ?? "single"),
    focused: "",
    focusRequest: 0,
    disabled: options.disabled === true,
    autoId: generatedId(options, "accordion"),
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

    const toggleItem = (item: PrimitiveAccordionItem): void => {
      const current = options();
      if (current.disabled === true || item.disabled === true) {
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
      // A press makes the trigger the tab stop, as pointer focus does.
      const patch: Partial<PrimitiveAccordionState> = { focused: item.value };
      if (get().value === undefined) {
        // The uncontrolled copy is written only while the host does not control
        // the set, so a controlled accordion never stores a value it will not
        // render.
        patch.open = next;
      }
      set(patch);
      emit("onChange", next);
    };

    return {
      openValues() {
        return openNow();
      },
      isOpen(value) {
        return openNow().includes(value);
      },
      toggle(value) {
        const item = (options().items ?? []).find((entry) => entry.value === value);
        if (item !== undefined) {
          toggleItem(item);
        }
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
    const keepMounted = options.keepMounted === true;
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
      };
    };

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
      state: (_current, _options, at) => {
        const item = itemAt(items, at.index);
        return { value: item?.value, level };
      },
      attrs: (): Record<string, AttrValue> => ({ "data-slot": "accordion-header" }),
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
      // The component's own name for the same element, kept so the exported
      // `AccordionSurface` still resolves to a real part.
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
            "data-state": openState(isOpen),
            "data-open": isOpen ? "" : undefined,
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
            tabStop: tabStop(current) === item.value,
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
            // panel mounted, so it keeps the reference.
            "aria-controls":
              isOpen || keepMounted ? prefix + "-panel-" + item.value : undefined,
            "aria-disabled": disabled ? "true" : undefined,
            "data-state": openState(isOpen),
            "data-open": isOpen ? "" : undefined,
            "data-disabled": disabled ? "" : undefined,
            "data-value": item.value,
            tabindex: tabStop(current) === item.value ? 0 : -1,
          };
        },
        on: (current, _options, ctx, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const list = enabledItems(items, current.disabled);
          return {
            click: () => ctx.api.toggle(item.value),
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
                ctx.api.toggle(item.value);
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
      },
      panel: {
        tag: "div",
        role: "region",
        when: (current, _options, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return false;
          }
          return openSet(current).includes(item.value) || keepMounted;
        },
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const isOpen = openSet(current).includes(item.value);
          return {
            value: item.value,
            open: isOpen,
            state: openState(isOpen),
            content: item.content ?? [],
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const isOpen = openSet(current).includes(item.value);
          const prefix = prefixOf(current, options);
          return {
            "data-slot": "accordion-panel",
            "data-part": "panel",
            id: prefix + "-panel-" + item.value,
            role: "region",
            "aria-labelledby": prefix + "-trigger-" + item.value,
            "data-state": openState(isOpen),
            "data-open": isOpen ? "" : undefined,
            "data-value": item.value,
            hidden: isOpen ? undefined : true,
          };
        },
      },
    };
  },
  agent: {
    actions: ["toggle", "setFocus"],
  },
});

// A segmented control primitive: one choice out of a short row, with one tab stop.
//
// It IS a single-choice control, unlike the toggle group: exactly one segment is
// checked, the checked segment carries the tab stop, and the arrows change the
// choice, not only the focus. That is the radio-group contract, so the items are
// `button[role=radio]` with `aria-checked` rather than pressed toggles.
//
// The primitive owns the choice, the tab stop and the movement model:
//
// - `value` is controlled when the host supplies it; the uncontrolled copy is
//   `selected` and is written only while `value` is absent, so a controlled
//   control never renders a value the host did not send. Both paths report
//   through `onChange` (the older `onValueChange` is folded by the kernel).
// - `activeValue` is the segment carrying `tabindex=0`. It starts at the checked
//   segment, follows a pointer focus or a key, and falls back to the first enabled
//   segment when the segment it names disappears or becomes disabled. When the
//   whole control is disabled no segment carries `tabindex` at all, which is what
//   the view-based component's stopped roving engine left behind.
// - `step(delta)` wraps at the ends (a radio group wraps), `edge("first"|"last")`
//   does not; both skip disabled segments. Arrow movement also selects, because
//   that is the radio-group contract.
//
// It does **not** own focus: focusing an element is DOM, and the kernel has none.
// The adapter that renders the segments focuses the button whose `data-value` is
// the new `activeValue` after the primitive's key handler has run.
//
// RTL: the horizontal pair follows the reading direction, read from the event's
// target at event time (the way the view-based component's roving engine does), so
// a group inside `dir=rtl` (or with `direction: rtl`) swaps the arrows.
//
// Parts are addressed by item index (`part("control-item", { index })`): the
// items array already has an order, and the kernel keeps no child registry.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindRovingGroup, readDirectionForKey } from "../bindings/roving-dom";
import { definePrimitive } from "../primitive";
import type { ReadingDirectionProbe } from "../kernel/input";
import type { AttrValue } from "../description";

/** One segment. */
export interface PrimitiveSegmentedControlItem {
  /** Reported through `onChange`; also the stable key. */
  readonly value: string;
  /** Visible text of the segment, and its accessible name. */
  readonly label: string;
  readonly disabled?: boolean;
}

export type PrimitiveSegmentedControlOrientation = "horizontal" | "vertical";

/** The keyboard facts a segmented-control key needs. */
interface SegmentedKeyInput {
  readonly key?: string;
  preventDefault(): void;
}

export type PrimitiveSegmentedControlOptions = {
  /** The selected value when controlled; leave undefined to let the control own it. */
  value?: string;
  /** The starting value when uncontrolled. */
  defaultValue?: string;
  disabled?: boolean;
  orientation?: PrimitiveSegmentedControlOrientation;
  /** Accessible name of the group. */
  label?: string;
  /** The segments, in render order. */
  items?: readonly PrimitiveSegmentedControlItem[];
  /** Adapter-owned probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /** Reports a new selection. */
  onChange?: (value: string) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (value: string) => void;
};

export type PrimitiveSegmentedControlState = {
  /** The host's value when it controls the control. */
  value: string | undefined;
  /** The uncontrolled copy; written only while `value` is absent. */
  selected: string;
  /** The value in effect: the controlled one, or the internal one. */
  activeValue: string;
  /** Monotonic counter bumped when keyboard navigation moves the active segment. */
  focusRequest: number;
  /** Whether the user has moved the tab stop (a pointer focus or a key). */
  touched: boolean;
  disabled: boolean;
};

export type PrimitiveSegmentedControlApi = {
  /** The value in effect: the controlled one, or the internal one. */
  value(): string;
  /** Selects a value through the same path a click takes. */
  select(value: string): void;
  /** Moves the tab stop without selecting anything. */
  setActive(value: string): void;
  /** Moves the tab stop one enabled segment forward or back; wraps at the ends. */
  step(delta: 1 | -1): void;
  /** Moves the tab stop to the first or last enabled segment. */
  edge(to: "first" | "last"): void;
  /** The value carrying the tab stop, or "". */
  activeValue(): string;
};

/** The segments that can take the tab stop, in render order. */
function enabledItems(
  items: readonly PrimitiveSegmentedControlItem[],
  controlDisabled: boolean,
): PrimitiveSegmentedControlItem[] {
  if (controlDisabled) {
    return [];
  }
  return items.filter((item) => item.disabled !== true);
}

/** The tab stop prefers the checked segment, then the first enabled one. */
function preferredActive(
  enabled: readonly PrimitiveSegmentedControlItem[],
  value: string,
): string {
  const hit = enabled.find((item) => item.value === value) ?? enabled[0];
  return hit?.value ?? "";
}

function itemAt(
  items: readonly PrimitiveSegmentedControlItem[],
  index: number | undefined,
): PrimitiveSegmentedControlItem | undefined {
  return index === undefined ? undefined : items[index];
}

export const segmentedControlPrimitive = definePrimitive<
  PrimitiveSegmentedControlOptions,
  PrimitiveSegmentedControlState,
  PrimitiveSegmentedControlApi
>({
  name: "segmented-control",
  defaults: {
    defaultValue: "",
    disabled: false,
    orientation: "horizontal",
    label: "",
    items: [],
    directionForKey: readDirectionForKey,
  },
  options: {
    value: "string",
    defaultValue: "string",
    disabled: "boolean",
    orientation: "string",
    label: "string",
    items: "value",
    directionForKey: "callback",
    onChange: "callback",
    onValueChange: "callback",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => {
    const items = options.items ?? [];
    const disabled = options.disabled === true;
    const selected = options.value ?? options.defaultValue ?? "";
    return {
      value: options.value,
      selected,
      activeValue: preferredActive(enabledItems(items, disabled), selected),
      focusRequest: 0,
      touched: false,
      disabled,
    };
  },
  sync: (options, state) => {
    const disabled = options.disabled === true;
    const enabled = enabledItems(options.items ?? [], disabled);
    // The value this update will leave in effect. `sync` runs before the kernel's
    // controlled fold, so `state.value` is the host's previous value here; a
    // removed controlled prop is latched by the kernel and remains in effect.
    const next = options.value ?? state.value ?? state.selected;
    const activeValid =
      state.activeValue !== "" && enabled.some((item) => item.value === state.activeValue);
    // The tab stop follows the selection until a pointer focus or a key moves it;
    // after that it stays where the user put it. A segment that disappeared (or
    // became disabled) falls back to the selection, then to the first enabled
    // segment; a disabled control has no tab stop at all.
    const activeValue = disabled
      ? ""
      : state.touched && activeValid
        ? state.activeValue
        : preferredActive(enabled, next);
    return { disabled, activeValue };
  },
  api: ({ get, set, options, emit }) => {
    const effective = (): string => {
      const current = get();
      return current.value ?? current.selected;
    };
    const enabled = (): PrimitiveSegmentedControlItem[] =>
      enabledItems(options().items ?? [], options().disabled === true);
    const setActive = (value: string, keyboard = false): void => {
      const current = get();
      if (current.activeValue === value && current.touched && !keyboard) {
        return;
      }
      set({
        activeValue: value,
        touched: true,
        ...(keyboard ? { focusRequest: current.focusRequest + 1 } : {}),
      });
    };
    const select = (value: string, keyboard = false): void => {
      const current = options();
      if (current.disabled === true) {
        return;
      }
      const item = (current.items ?? []).find((candidate) => candidate.value === value);
      if (item === undefined || item.disabled === true) {
        return;
      }
      // A pointer focus or a key on a segment makes it the tab stop even when the
      // value does not change.
      setActive(value, keyboard);
      if (effective() === value) {
        return;
      }
      // The controlled path reports without writing; the host's copy stays the
      // single source of truth.
      if (get().value === undefined) {
        set({ selected: value });
      }
      emit("onChange", value);
    };
    return {
      value() {
        return effective();
      },
      select,
      setActive,
      step(delta) {
        const list = enabled();
        if (list.length === 0) {
          return;
        }
        const index = list.findIndex((item) => item.value === get().activeValue);
        const start = index === -1 ? (delta > 0 ? -1 : 0) : index;
        const next = ((start + delta) % list.length + list.length) % list.length;
        const target = list[next];
        if (target !== undefined) {
          select(target.value, true);
        }
      },
      edge(to) {
        const list = enabled();
        const target = to === "first" ? list[0] : list[list.length - 1];
        if (target !== undefined) {
          select(target.value, true);
        }
      },
      activeValue() {
        return get().activeValue;
      },
    };
  },
  slots: (_state, options) => {
    const items = options.items ?? [];
    const orientation = options.orientation ?? "horizontal";

    const checkedOf = (current: PrimitiveSegmentedControlState): string =>
      current.value ?? current.selected;

    const rowDisabled = (
      current: PrimitiveSegmentedControlState,
      item: PrimitiveSegmentedControlItem,
    ): boolean => current.disabled || item.disabled === true;

    const tabIndexOf = (
      current: PrimitiveSegmentedControlState,
      item: PrimitiveSegmentedControlItem,
    ): number | undefined => {
      // The view-based component's roving engine removed every tabindex when the
      // control was disabled, so no segment is a tab stop then.
      if (current.disabled) {
        return undefined;
      }
      return current.activeValue === item.value ? 0 : -1;
    };

    /** The group element: shared by `root` and its `control` alias. */
    const groupAttrs = (
      current: PrimitiveSegmentedControlState,
    ): Record<string, AttrValue> => ({
      role: "group",
      "data-slot": "segmented-control",
      "data-part": "control",
      "aria-label": options.label === "" ? undefined : options.label,
      "aria-disabled": current.disabled ? "true" : undefined,
      "data-orientation": orientation,
      "data-disabled": current.disabled ? "" : undefined,
      "data-value": checkedOf(current),
      "data-count": items.length,
    });

    const groupState = (current: PrimitiveSegmentedControlState): Record<string, unknown> => ({
      value: checkedOf(current),
      activeValue: current.activeValue,
      disabled: current.disabled,
      orientation,
      count: items.length,
    });

    const keydownFor = (
      item: PrimitiveSegmentedControlItem,
      ctx: { api: PrimitiveSegmentedControlApi },
    ) => {
      return (event: unknown) => {
        if (options.disabled === true) {
          return;
        }
        const input = event as SegmentedKeyInput;
        const key = input.key;
        const horizontal = orientation === "horizontal";
        const direction = options.directionForKey?.(event) ?? "ltr";
        const rtl = horizontal && direction === "rtl";
        const nextKey = horizontal ? (rtl ? "ArrowLeft" : "ArrowRight") : "ArrowDown";
        const previousKey = horizontal ? (rtl ? "ArrowRight" : "ArrowLeft") : "ArrowUp";
        if (key === " " || key === "Spacebar" || key === "Enter") {
          // Space is the radio-group key; Enter is what a native button does.
          // preventDefault keeps the click from selecting a second time.
          input.preventDefault();
          ctx.api.select(item.value);
          return;
        }
        if (key === nextKey) {
          input.preventDefault();
          ctx.api.setActive(item.value);
          ctx.api.step(1);
          return;
        }
        if (key === previousKey) {
          input.preventDefault();
          ctx.api.setActive(item.value);
          ctx.api.step(-1);
          return;
        }
        if (key === "Home") {
          input.preventDefault();
          ctx.api.edge("first");
          return;
        }
        if (key === "End") {
          input.preventDefault();
          ctx.api.edge("last");
        }
      };
    };

    return {
      // Always the group, so a composed surface that only names `root` still
      // renders the control. `data-part="control"` keeps the view component's
      // markup, where the root IS the control.
      root: {
        tag: "div",
        role: "group",
        state: groupState,
        attrs: groupAttrs,
        bind: (el, ctx) =>
          bindRovingGroup(el, ctx, {
            selector: '[data-part="control-item"]',
            targetValue: (_s, api) => api.activeValue(),
            focusRequest: (s) => s.focusRequest,
          }),
      },
      // The reference name of the same element, kept for the generated parts
      // surface (`SegmentedControlControl`).
      control: {
        tag: "div",
        role: "group",
        state: groupState,
        attrs: groupAttrs,
      },
      "control-item": {
        tag: "button",
        role: "radio",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          const checked = item !== undefined && item.value === checkedOf(current);
          return {
            value: item?.value,
            label: item?.label ?? "",
            checked,
            disabled: item === undefined ? true : rowDisabled(current, item),
            state: checked ? "checked" : "unchecked",
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const checked = item.value === checkedOf(current);
          const disabled = rowDisabled(current, item);
          return {
            type: "button",
            role: "radio",
            "aria-checked": checked ? "true" : "false",
            "aria-disabled": disabled ? "true" : undefined,
            // A disabled segment is a real disabled button: unreachable by pointer
            // and skipped by the roving movement.
            disabled: disabled ? true : undefined,
            "data-value": item.value,
            "data-slot": "segmented-control-item",
            "data-part": "control-item",
            "data-state": checked ? "checked" : "unchecked",
            "data-checked": checked ? "" : undefined,
            "data-disabled": disabled ? "" : undefined,
            tabindex: tabIndexOf(current, item),
          };
        },
        on: (_current, _options, ctx, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          return {
            click: () => ctx.api.select(item.value),
            keydown: keydownFor(item, ctx),
            // Pointer focus and Tab both land on a segment without a keydown;
            // tracking them makes the tab stop follow every way focus arrives.
            focus: () => ctx.api.setActive(item.value),
          };
        },
      },
    };
  },
  agent: {
    actions: ["select"],
    contract: ({ api }) => ({
      state: () => api.value(),
      restore: (value) => {
        api.select(value);
        return true;
      },
    }),
  },
});

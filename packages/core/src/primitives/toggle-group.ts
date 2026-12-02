// A toggle group primitive: a row of toggles with one roving tab stop and one
// value list.
//
// A single-select toggle group is NOT a radio group, and this primitive keeps
// that distinction visible:
//
//   radio group    one choice always, role=radio / aria-checked, arrows move and
//                  select, "none selected" is not a state
//   toggle group   each button is independently pressable (aria-pressed), the
//                  group is only *coordinatised* by type="single": at most one is
//                  pressed and pressing it again leaves none pressed, arrows move
//                  focus without changing the value
//
// The value is a list in both types, exactly like the accordion's open set: one
// normalisation makes "single" a fact (at most one value) rather than a
// convention a host could break.
//
// What the primitive owns:
//
// - the pressed set: `values()` (normalised, item order), `toggle(value)`, the
//   controlled `value` and the uncontrolled copy, and the `onChange` report
//   (the older `onValueChange` is folded by the kernel);
// - the tab stop: `focused` names the button the user last went to, and every
//   item part writes its own tabindex from `focusValue()` — last focused, else a
//   pressed button, else the first enabled one, and nothing at all while the group
//   is disabled;
// - the movement model: `stepFocus(±1)` and `edgeFocus("first"|"last")` skip
//   disabled buttons and clamp at the ends (movement never wraps: an arrow moves
//   focus, it does not change a value).
//
// It does **not** own focus: focusing an element is DOM, and the kernel has none.
// The adapter that renders the buttons focuses the one whose `data-value` is the
// new `focusValue()` after the primitive's key handler has run.
//
// RTL: the view-based component swapped the horizontal arrows from the computed
// direction. The primitive leaves the horizontal pair left-to-right, because it
// has no element to ask, and documents the limitation (the same choice
// primitives/checkbox-group makes); a host that needs the swap can pass the
// orientation it wants or handle the keys itself.
//
// Parts are addressed by item index (`part("toggle", { index })`).
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { bindRovingGroup, readDirectionForKey } from "../bindings/roving-dom";
import { inputKey, preventInputDefault } from "../kernel/input";
import type { ReadingDirectionProbe } from "../kernel/input";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** One button in the group. */
export interface PrimitiveToggleGroupItem {
  /** Identity of the button; it is the value the pressed list carries. */
  readonly value: string;
  /** The button's text, and its accessible name. */
  readonly label: string;
  /** A disabled button cannot be pressed or reached with the arrows. */
  readonly disabled?: boolean;
  /**
   * Content rendered before the label; composition by description. The kernel
   * only reads its presence — the content is the adapter's — and the wrapper is
   * `aria-hidden`, so the label stays the accessible name.
   */
  readonly icon?: readonly unknown[];
}

/** `single` keeps at most one value pressed; `multiple` keeps a set. */
export type PrimitiveToggleGroupType = "single" | "multiple";

export type PrimitiveToggleGroupOrientation = "horizontal" | "vertical";

export type PrimitiveToggleGroupOptions = {
  /** The host's pressed values. A present value makes the group controlled. */
  value?: readonly string[];
  /** What is pressed when the host does not control it. */
  defaultValue?: readonly string[];
  /** Whether one value or a set may be pressed. */
  type?: PrimitiveToggleGroupType;
  /** Axis of the group, which decides which arrow keys move. */
  orientation?: PrimitiveToggleGroupOrientation;
  /** Disables every button at once. */
  disabled?: boolean;
  /** The buttons, in render order. */
  items?: readonly PrimitiveToggleGroupItem[];
  /** Accessible name of the group. */
  label?: string;
  /** The group's own id. Nothing is generated when it is absent. */
  id?: string;
  /** Adapter-overridable probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /** Reports the next pressed list; the host owns what follows. */
  onChange?: (values: string[]) => void;
  /** Older name for `onChange`; folded by the kernel, one call per gesture. */
  onValueChange?: (values: string[]) => void;
};

export type PrimitiveToggleGroupState = {
  /** The host's pressed list, when it controls the group. */
  value: readonly string[] | undefined;
  /** The uncontrolled copy of the pressed list. */
  pressed: readonly string[];
  /** The button the user last moved to, or "" when none. */
  focused: string;
  /** Monotonic counter bumped when keyboard navigation moves toggle focus. */
  focusRequest: number;
  disabled: boolean;
};

export type PrimitiveToggleGroupApi = {
  /** The pressed values, in item order, as the group renders them. */
  values(): string[];
  /** Presses or releases one button, exactly as a click on it would. */
  toggle(value: string): void;
  /** Makes one button the tab stop without pressing it. */
  setFocus(value: string): void;
  /** Moves the tab stop one enabled button forward or back; clamps at the ends. */
  stepFocus(delta: 1 | -1): void;
  /** Moves the tab stop to the first or last enabled button. */
  edgeFocus(to: "first" | "last"): void;
  /** The value carrying the tab stop, or "" when the group has none. */
  focusValue(): string;
};

/**
 * Drops duplicate values and, for `single`, everything after the first.
 *
 * Toggling the pressed button again in single mode produces an empty list rather
 * than a refusal: a toggle can always be turned off, which is the difference
 * between this and a radio group.
 *
 * Local rather than imported from ./components/toggle-group: a primitive must
 * not pull the view-based component's module (and its component runtime) into its
 * own graph. The two must stay in step.
 */
function normalizeValues(
  values: readonly string[],
  type: PrimitiveToggleGroupType,
): readonly string[] {
  const unique = [...new Set(values)];
  return type === "single" ? unique.slice(0, 1) : unique;
}

/** The buttons that can take the tab stop, in render order. */
function enabledItems(
  items: readonly PrimitiveToggleGroupItem[],
  groupDisabled: boolean,
): PrimitiveToggleGroupItem[] {
  if (groupDisabled) {
    return [];
  }
  return items.filter((item) => item.disabled !== true);
}

/**
 * The button that carries tabindex=0: the one the user last moved to while it is
 * still reachable, then a pressed one (the state the user is most likely to
 * continue working from), then the first enabled one.
 */
function tabStopOf(
  enabled: readonly PrimitiveToggleGroupItem[],
  pressed: readonly string[],
  focused: string,
): string {
  const byFocus = enabled.find((item) => item.value === focused);
  const byPressed = enabled.find((item) => pressed.includes(item.value));
  return (byFocus ?? byPressed ?? enabled[0])?.value ?? "";
}

function itemAt(
  items: readonly PrimitiveToggleGroupItem[],
  index: number | undefined,
): PrimitiveToggleGroupItem | undefined {
  return index === undefined ? undefined : items[index];
}

/** Whether the item carries a non-empty icon description. */
function hasIcon(item: PrimitiveToggleGroupItem): boolean {
  return item.icon !== undefined && item.icon.length > 0;
}

export const toggleGroupPrimitive = definePrimitive<
  PrimitiveToggleGroupOptions,
  PrimitiveToggleGroupState,
  PrimitiveToggleGroupApi
>({
  name: "toggle-group",
  defaults: {
    defaultValue: [],
    type: "single",
    orientation: "horizontal",
    disabled: false,
    items: [],
    label: "",
    id: "",
    directionForKey: readDirectionForKey,
  },
  options: {
    value: "value",
    defaultValue: "value",
    type: "string",
    orientation: "string",
    disabled: "boolean",
    items: "value",
    label: "string",
    id: "id",
    directionForKey: "callback",
    onChange: "callback",
    onValueChange: "callback",
  },
  controlled: ["value"],
  aliasedAs: { onChange: ["onValueChange"] },
  state: (options) => ({
    value: options.value,
    pressed: normalizeValues(options.defaultValue ?? [], options.type ?? "single"),
    focused: "",
    focusRequest: 0,
    disabled: options.disabled === true,
  }),
  sync: (options) => ({
    disabled: options.disabled === true,
  }),
  api: ({ get, set, options, emit }) => {
    const typeOf = (): PrimitiveToggleGroupType => options().type ?? "single";
    const pressedNow = (): string[] =>
      [...normalizeValues(get().value ?? get().pressed, typeOf())];
    const enabled = (): PrimitiveToggleGroupItem[] =>
      enabledItems(options().items ?? [], options().disabled === true);
    const focusValue = (): string =>
      tabStopOf(enabled(), pressedNow(), get().focused);
    const setFocus = (value: string, keyboard = false): void => {
      const current = get();
      if (current.focused !== value || keyboard) {
        set({
          focused: value,
          ...(keyboard ? { focusRequest: current.focusRequest + 1 } : {}),
        });
      }
    };
    const toggleItem = (item: PrimitiveToggleGroupItem): void => {
      const current = options();
      if (current.disabled === true || item.disabled === true) {
        return;
      }
      const type = current.type ?? "single";
      const pressed = normalizeValues(get().value ?? get().pressed, type);
      let next: string[];
      if (pressed.includes(item.value)) {
        next = pressed.filter((value) => value !== item.value);
      } else if (type === "single") {
        next = [item.value];
      } else {
        next = [...pressed, item.value];
      }
      // A press makes the button the tab stop, as a pointer focus does.
      setFocus(item.value);
      if (get().value === undefined) {
        set({ pressed: next });
      }
      emit("onChange", next);
    };
    return {
      values() {
        return pressedNow();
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
        let target: PrimitiveToggleGroupItem | undefined;
        if (index === -1) {
          target = delta > 0 ? list[0] : list[list.length - 1];
        } else {
          // Movement clamps at the ends instead of wrapping: arrows move between
          // buttons (they never change a value), so stopping at the edge is less
          // surprising than jumping across the group.
          target = list[index + delta];
        }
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
    const orientation = options.orientation ?? "horizontal";
    const forward = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
    const backward = orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";

    const pressedSet = (current: PrimitiveToggleGroupState): Set<string> =>
      new Set(normalizeValues(current.value ?? current.pressed, type));

    const rowDisabled = (
      current: PrimitiveToggleGroupState,
      item: PrimitiveToggleGroupItem,
    ): boolean => current.disabled || item.disabled === true;

    const tabStop = (current: PrimitiveToggleGroupState): string =>
      tabStopOf(enabledItems(items, current.disabled), [...pressedSet(current)], current.focused);

    /** The group element: shared by `root` and its `group` alias. */
    const groupAttrs = (
      current: PrimitiveToggleGroupState,
    ): Record<string, AttrValue> => ({
      role: "group",
      "data-slot": "toggle-group",
      "data-part": "group",
      id: options.id === "" ? undefined : options.id,
      "aria-orientation": orientation,
      "aria-label": options.label === "" ? undefined : options.label,
      "data-orientation": orientation,
      "data-type": type,
      "data-disabled": current.disabled ? "" : undefined,
    });

    const groupState = (current: PrimitiveToggleGroupState): Record<string, unknown> => ({
      values: [...pressedSet(current)],
      focusValue: tabStop(current),
      disabled: current.disabled,
      orientation,
      type,
    });

    return {
      // Always the group, so a composed surface that only names `root` still
      // renders the control (`data-part="group"` is the view component's name for
      // it).
      root: {
        tag: "div",
        role: "group",
        state: groupState,
        attrs: groupAttrs,
        bind: (el, ctx) =>
          bindRovingGroup(el, ctx, {
            selector: '[data-part="toggle"]',
            targetValue: (_s, api) => api.focusValue(),
            focusRequest: (s) => s.focusRequest,
          }),
      },
      // The reference name of the same element, kept for the generated parts
      // surface (`ToggleGroupGroup`).
      group: {
        tag: "div",
        role: "group",
        state: groupState,
        attrs: groupAttrs,
      },
      toggle: {
        tag: "button",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          const isPressed = item !== undefined && pressedSet(current).has(item.value);
          return {
            value: item?.value,
            label: item?.label ?? "",
            pressed: isPressed,
            disabled: item === undefined ? true : rowDisabled(current, item),
            state: isPressed ? "on" : "off",
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const isPressed = pressedSet(current).has(item.value);
          const disabled = rowDisabled(current, item);
          const stop = tabStop(current);
          return {
            type: "button",
            "data-slot": "toggle",
            "data-part": "toggle",
            // aria-pressed, never aria-checked: these are toggles, and a radio
            // group is a different component with different semantics.
            "aria-pressed": isPressed ? "true" : "false",
            "aria-disabled": disabled ? "true" : undefined,
            "data-state": isPressed ? "on" : "off",
            "data-pressed": isPressed ? "" : undefined,
            "data-disabled": disabled ? "" : undefined,
            "data-value": item.value,
            tabindex: stop === item.value ? 0 : -1,
          };
        },
        on: (_current, _options, ctx, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          return {
            click: () => ctx.api.toggle(item.value),
            // Pointer focus and Tab both land on a button without a keydown;
            // tracking them keeps the tab stop on the button the user is on.
            focus: () => ctx.api.setFocus(item.value),
            keydown: (event) => {
              if (options.disabled === true || item.disabled === true) {
                return;
              }
              const key = inputKey(event);
              if (key === "Enter" || key === " " || key === "Spacebar") {
                // preventDefault keeps the native button from also firing its
                // click for this press, which would toggle twice.
                preventInputDefault(event);
                ctx.api.toggle(item.value);
                return;
              }
              const horizontal = orientation === "horizontal";
              const rtl = horizontal && (options.directionForKey?.(event) ?? "ltr") === "rtl";
              const nextKey = horizontal ? (rtl ? backward : forward) : forward;
              const prevKey = horizontal ? (rtl ? forward : backward) : backward;
              // The key's button is the tab stop: a key can only arrive on the
              // focused button, and focus tracking keeps the two in step.
              if (key === nextKey) {
                // preventDefault even when the movement clamps: at the end of the
                // group an arrow must not start scrolling the page instead.
                preventInputDefault(event);
                ctx.api.setFocus(item.value);
                ctx.api.stepFocus(1);
                return;
              }
              if (key === prevKey) {
                preventInputDefault(event);
                ctx.api.setFocus(item.value);
                ctx.api.stepFocus(-1);
                return;
              }
              if (key === "Home") {
                preventInputDefault(event);
                ctx.api.edgeFocus("first");
                return;
              }
              if (key === "End") {
                preventInputDefault(event);
                ctx.api.edgeFocus("last");
              }
            },
          };
        },
      },
      icon: {
        tag: "span",
        when: (_current, _options, at) => {
          const item = itemAt(items, at.index);
          return item !== undefined && hasIcon(item);
        },
        state: (_current, _options, at) => {
          const item = itemAt(items, at.index);
          return { icon: item?.icon ?? [], label: item?.label ?? "" };
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-icon": "",
          "data-slot": "toggle-icon",
          "data-part": "icon",
          "aria-hidden": "true",
        }),
      },
    };
  },
  agent: {
    actions: ["toggle"],
  },
});

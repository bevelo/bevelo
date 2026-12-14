// A checkbox group primitive: a labelled set of independent choices with one
// tab stop.
//
// It is not a radio group in different clothes. A radio group holds exactly one
// value and "none" is not a state; a checkbox group holds a *set*, every box
// toggles on its own, and "none chosen" is the normal starting point. So the
// value is a list of item ids, normalised against the items on every read: the
// reported array is always in item order, never in click order, and always a
// fresh array, so a host that compares by identity sees a new value only when the
// set actually changed.
//
// What the kernel owns, and what it deliberately does not:
//
// - The **set**: `toggle(id)`, `values()` (normalised), the controlled `value`
//   and the uncontrolled copy, and the `onChange` report.
// - The **tab stop**: `activeId` names the one item whose control carries
//   `tabindex=0`. Every item part writes its own tabindex from it, so the tab
//   stop is a fact of the state rather than something an adapter's DOM engine
//   writes behind the renderer's back.
// - The **movement model**: `stepActive(±1)` and `edgeActive("first"|"last")`
//   walk the enabled items, skipping disabled ones and clamping at the ends —
//   nothing is "selected" in the radio sense, so wrapping would be a jump with no
//   model behind it. Space toggles the focused box here too, because a
//   `span[role=checkbox]` has no native activation.
//
// It does **not** own focus itself: focusing an element is DOM, and the kernel has
// none. The adapter that renders the items calls `stepActive`/`edgeActive` on the
// keys its orientation names and then focuses the element whose `data-value` is
// the new `activeId`. That split also keeps the host's elements the only ones
// that ever receive focus.
//
// RTL needs DOM: swapping the horizontal arrows means reading the computed
// direction. A headless primitive has no element to ask, so the
// horizontal pair is left-to-right; a host that needs the swap flips the
// `orientation` it passes or handles the keys itself.
//
// Parts are addressed by item index (`part("item", { index })`): the kernel has
// no child registry, and an items array already has an order.
//
// @stable

import { bindRovingGroup } from "../bindings/roving-dom";
import { inputKey, preventInputDefault } from "../kernel/input";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** One box in the group. */
export interface PrimitiveCheckboxGroupItem {
  /** Identity of the box; it is the id the reported list carries. */
  readonly id: string;
  /** Visible text, and the box's accessible name. */
  readonly label: string;
  /** Secondary text under the label. Presentational: the name stays `label`. */
  readonly description?: string;
  /** A disabled box cannot be toggled or reached with the arrows. */
  readonly disabled?: boolean;
}

/** Why a checkbox group's chosen list changed. */
export type CheckboxGroupChangeReason = "press" | "imperative";

/** Which arrow pair moves between boxes. */
export type PrimitiveCheckboxGroupOrientation = "horizontal" | "vertical";

export type PrimitiveCheckboxGroupOptions = {
  /** The host's chosen ids. A present value makes the group controlled. */
  value?: readonly string[];
  /** What is chosen when the host does not control it. */
  defaultValue?: readonly string[];
  /** Accessible name of the group. */
  label?: string;
  /** The boxes, in render order. The reported list follows this order. */
  items?: readonly PrimitiveCheckboxGroupItem[];
  orientation?: PrimitiveCheckboxGroupOrientation;
  /** Disables every box at once. */
  disabled?: boolean;
  /** Reports the next chosen list; the host owns what follows. */
  onChange?: (ids: string[], details: ChangeDetails<CheckboxGroupChangeReason>) => void;
};

export type PrimitiveCheckboxGroupState = {
  /** The host's list, when it controls the group. */
  value: readonly string[] | undefined;
  /** The uncontrolled copy of the chosen set. */
  selected: readonly string[];
  /** The id whose control carries the tab stop, or "" when there is none. */
  activeId: string;
  /** Monotonic counter bumped when keyboard navigation moves the active box. */
  focusRequest: number;
  disabled: boolean;
};

export type PrimitiveCheckboxGroupApi = {
  /** The chosen ids, in item order, as the group renders them. */
  values(): string[];
  /** Toggles one box, exactly as a click on it would. With an event, the change reports a press. */
  toggle(id: string, event?: unknown): void;
  /** Makes one box the tab stop without focusing it. */
  setActive(id: string): void;
  /** Moves the tab stop one enabled box forward or back; clamps at the ends. */
  stepActive(delta: 1 | -1): void;
  /** Moves the tab stop to the first or last enabled box. */
  edgeActive(to: "first" | "last"): void;
  /** The id carrying the tab stop, or "". */
  activeId(): string;
};

/** The ids in item order, deduplicated, with ids no item carries dropped. */
function orderIds(
  items: readonly PrimitiveCheckboxGroupItem[],
  ids: readonly string[],
): string[] {
  const wanted = new Set(ids);
  return items.filter((item) => wanted.has(item.id)).map((item) => item.id);
}

function itemAt(
  items: readonly PrimitiveCheckboxGroupItem[],
  index: number | undefined,
): PrimitiveCheckboxGroupItem | undefined {
  return index === undefined ? undefined : items[index];
}

export const checkboxGroupPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveCheckboxGroupOptions,
  PrimitiveCheckboxGroupState,
  PrimitiveCheckboxGroupApi
>({
  name: "checkbox-group",
  defaults: {
    defaultValue: [],
    label: "",
    items: [],
    orientation: "vertical",
    disabled: false,
  },
  options: {
    value: "value",
    defaultValue: "value",
    label: "string",
    items: "value",
    orientation: "string",
    disabled: "boolean",
    onChange: "callback",
  },
  controlled: ["value"],
  state: (options) => {
    const items = options.items ?? [];
    const selected = orderIds(items, options.value ?? options.defaultValue ?? []);
    return {
      value: options.value,
      selected,
      activeId: initialActiveId(items, selected, options.disabled === true),
      focusRequest: 0,
      disabled: options.disabled === true,
    };
  },
  sync: (options, state) => {
    const items = options.items ?? [];
    const enabled = enabledItems(items, options.disabled === true);
    const stillValid = enabled.some((item) => item.id === state.activeId);
    const nextActive = stillValid
      ? state.activeId
      : (chosenActiveId(enabled, orderIds(items, state.value ?? state.selected)) ?? "");
    return {
      disabled: options.disabled === true,
      ...(nextActive === state.activeId ? {} : { activeId: nextActive }),
    };
  },
  api: ({ get, set, options, emit }) => {
    const chosen = (): string[] => {
      const current = get();
      return orderIds(options().items ?? [], current.value ?? current.selected);
    };
    const enabled = (): PrimitiveCheckboxGroupItem[] =>
      enabledItems(options().items ?? [], options().disabled === true);
    const setActive = (id: string, focus?: boolean): void => {
      const current = get();
      if (current.activeId !== id || focus === true) {
        set({
          activeId: id,
          ...(focus === true ? { focusRequest: current.focusRequest + 1 } : {}),
        });
      }
    };
    return {
      values() {
        return chosen();
      },
      toggle(id, event) {
        const opts = options();
        if (opts.disabled === true) {
          return;
        }
        const items = opts.items ?? [];
        const item = items.find((candidate) => candidate.id === id);
        if (item === undefined || item.disabled === true) {
          return;
        }
        const next = new Set(chosen());
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        const ids = orderIds(items, [...next]);
        const details = createDetails<CheckboxGroupChangeReason>({
          reason: event === undefined ? "imperative" : "press",
          ...(event === undefined ? {} : { event }),
        });
        emit("onChange", ids, details);
        // A controlled group never renders a value the host did not send: the
        // kernel refuses the write.
        if (get().value === undefined && !details.canceled) {
          set({ selected: ids });
        }
        // Clicking a box also makes it the tab stop, as pointer focus does.
        setActive(id);
      },
      setActive,
      stepActive(delta) {
        const list = enabled();
        if (list.length === 0) {
          return;
        }
        const current = list.findIndex((item) => item.id === get().activeId);
        let target: PrimitiveCheckboxGroupItem | undefined;
        if (current === -1) {
          target = delta > 0 ? list[0] : list[list.length - 1];
        } else {
          target = list[current + delta];
        }
        if (target === undefined) {
          return;
        }
        setActive(target.id, true);
      },
      edgeActive(to) {
        const list = enabled();
        if (list.length === 0) {
          return;
        }
        setActive((to === "first" ? list[0] : list[list.length - 1])?.id ?? "", true);
      },
      activeId() {
        return get().activeId;
      },
    };
  },
  slots: (_state, options) => {
    const items = options.items ?? [];
    const orientation = options.orientation ?? "vertical";
    const forward = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
    const backward = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";

    /** The chosen set, as the parts render it. */
    const chosenSet = (current: PrimitiveCheckboxGroupState): Set<string> =>
      new Set(orderIds(items, current.value ?? current.selected));

    const rowDisabled = (
      current: PrimitiveCheckboxGroupState,
      item: PrimitiveCheckboxGroupItem,
    ): boolean => current.disabled || item.disabled === true;

    const tabIndexOf = (
      current: PrimitiveCheckboxGroupState,
      item: PrimitiveCheckboxGroupItem,
    ): number => {
      if (rowDisabled(current, item)) {
        return -1;
      }
      return current.activeId === item.id ? 0 : -1;
    };

    return {
      // The group element. `data-part="group"` is the slot name the stylesheet
      // selects.
      root: {
        tag: "div",
        role: "group",
        state: (current) => ({
          value: orderIds(items, current.value ?? current.selected),
          disabled: current.disabled,
          orientation,
          activeId: current.activeId,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          role: "group",
          "data-slot": "checkbox-group",
          "data-part": "group",
          // A group's name is the only thing that tells a screen-reader user
          // these boxes belong together.
          "aria-label": options.label || undefined,
          "aria-disabled": current.disabled ? "true" : undefined,
          "data-orientation": orientation,
          "data-count": String(items.length),
          "data-disabled": current.disabled ? "" : undefined,
        }),
        bind: (el, ctx) =>
          bindRovingGroup(el, ctx, {
            role: "checkbox",
            targetValue: (s) => s.activeId,
            focusRequest: (s) => s.focusRequest,
          }),
      },
      // One row per item: the click target for the whole line.
      item: {
        tag: "div",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          return {
            id: item?.id,
            checked: item === undefined ? false : chosenSet(current).has(item.id),
            disabled: item === undefined ? true : rowDisabled(current, item),
            state: item !== undefined && chosenSet(current).has(item.id) ? "checked" : "unchecked",
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const checked = chosenSet(current).has(item.id);
          return {
            "data-state": checked ? "checked" : "unchecked",
            "data-checked": checked ? "" : undefined,
            "data-disabled": rowDisabled(current, item) ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          return {
            click: (event) => ctx.api.toggle(item.id, event),
          };
        },
      },
      // The control: role=checkbox, the tab stop and the keyboard path.
      checkbox: {
        tag: "span",
        role: "checkbox",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          const checked = item === undefined ? false : chosenSet(current).has(item.id);
          return {
            id: item?.id,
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
          const checked = chosenSet(current).has(item.id);
          const disabled = rowDisabled(current, item);
          return {
            role: "checkbox",
            "data-slot": "checkbox",
            "data-part": "checkbox",
            "aria-checked": checked ? "true" : "false",
            // The label is a sibling, so the control's name is the item's text.
            "aria-label": item.label,
            "aria-disabled": disabled ? "true" : undefined,
            "data-value": item.id,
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
            // Pointer focus and Tab both land here without a keydown; tracking
            // them makes the tab stop follow every way focus arrives.
            focus: () => ctx.api.setActive(item.id),
            keydown: (event) => {
              if (rowDisabled(ctx.state, item)) {
                return;
              }
              const key = inputKey(event);
              if (key === " " || key === "Spacebar") {
                // A `span[role=checkbox]` has no native activation, so Space is
                // this handler's; preventDefault keeps the page from scrolling.
                preventInputDefault(event);
                ctx.api.toggle(item.id, event);
                return;
              }
              if (key === forward) {
                // preventDefault even when the movement clamps: at the end of the
                // group an arrow must not start scrolling the page instead.
                preventInputDefault(event);
                ctx.api.stepActive(1);
                return;
              }
              if (key === backward) {
                preventInputDefault(event);
                ctx.api.stepActive(-1);
                return;
              }
              if (key === "Home") {
                preventInputDefault(event);
                ctx.api.edgeActive("first");
                return;
              }
              if (key === "End") {
                preventInputDefault(event);
                ctx.api.edgeActive("last");
              }
            },
          };
        },
      },
      // The drawn mark, shared with a standalone checkbox's hook.
      indicator: {
        tag: "span",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          return {
            checked: item === undefined ? false : chosenSet(current).has(item.id),
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          const checked = item !== undefined && chosenSet(current).has(item.id);
          return {
            "aria-hidden": "true",
            "data-indicator": "",
            "data-state": checked ? "checked" : "unchecked",
            "data-checked": checked ? "" : undefined,
            "data-slot": "checkbox-indicator",
            "data-part": "indicator",
          };
        },
      },
      // The words. Their own part so a host can place them around the control.
      label: {
        tag: "span",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (_current, _options, at) => ({ label: itemAt(items, at.index)?.label ?? "" }),
        attrs: (): Record<string, AttrValue> => ({ "data-label": "" }),
      },
      // Secondary text: presentational, so the name stays `label`.
      description: {
        tag: "span",
        when: (_current, _options, at) => {
          const item = itemAt(items, at.index);
          return item?.description !== undefined && item.description !== "";
        },
        state: (_current, _options, at) => ({
          description: itemAt(items, at.index)?.description ?? "",
        }),
        attrs: (): Record<string, AttrValue> => ({ "data-description": "" }),
      },
    };
  },
  agent: {
    actions: {
      toggle: { args: { id: "string" } },
    },
  },
});

/** The boxes that can take the tab stop, in render order. */
function enabledItems(
  items: readonly PrimitiveCheckboxGroupItem[],
  groupDisabled: boolean,
): PrimitiveCheckboxGroupItem[] {
  if (groupDisabled) {
    return [];
  }
  return items.filter((item) => item.disabled !== true);
}

/** The tab stop prefers a chosen box, then the first enabled one. */
function chosenActiveId(
  enabled: readonly PrimitiveCheckboxGroupItem[],
  selected: readonly string[],
): string | undefined {
  const chosen = new Set(selected);
  const pick = enabled.find((item) => chosen.has(item.id)) ?? enabled[0];
  return pick?.id;
}

function initialActiveId(
  items: readonly PrimitiveCheckboxGroupItem[],
  selected: readonly string[],
  groupDisabled: boolean,
): string {
  return chosenActiveId(enabledItems(items, groupDisabled), selected) ?? "";
}

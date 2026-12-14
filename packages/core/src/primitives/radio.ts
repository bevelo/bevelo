// A radio group on the headless kernel: one selection out of a list, with a
// roving tab stop.
//
// The kernel owns two pieces of bookkeeping (which value is chosen when the
// host does not control it, and which radio carries the tabindex) plus the
// movement model:
//
// - arrows move *and* select, skipping disabled radios;
// - Home/End move focus only (the APG radio pattern says so);
// - Space selects the radio that carries the tab stop.
//
// Horizontal arrows follow the reading direction; the listener reads
// `:dir(rtl)` from the element the event currentTarget points at, which is the
// one DOM fact the kernel takes from a live event. Vertical groups never flip.
//
// Focus is the adapter's job: the kernel has no elements, so `step`, `jump` and
// `select` record the value whose element should be focused (`state.focus`) and
// the adapter focuses `[role=radio][data-value=…]` after the listener returns.
// The tabindex itself is written by the primitive on every control, so the
// roving engine and the renderer cannot disagree about it.
//
// Parts are addressed by item index (`part("radio", { index })`): an items array
// already has an order and the kernel has no child registry.
//
// Markup: every item is a `label[data-slot="label"]` row holding the dot
// (`span[role=radio][data-slot="radio"]`, with the mark inside) and the visible
// text beside it, because the stylesheet sizes `[data-slot="radio"]` to the
// 16px circle. The row keeps the click listener (a label's activation only
// reaches a labelable descendant, and a span is not one). The hidden form
// carriers are siblings of the rows, one per item, as `formValueCarrier`
// renders them.
//
// @stable

import { bindRovingGroup, readDirectionForKey } from "../bindings/roving-dom";
import { definePrimitive } from "../primitive";
import type { ReadingDirectionProbe } from "../kernel/input";
import type { AttrValue } from "../description";
import { formValueCarrier } from "../foundation/forms";
import { bindFormCarrier, controlOf, formOf, registerControl, submitImplicitly } from "../bindings/form-carrier";
import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import type { RadioItem } from "./radio-logic";

/** One radio in the group. */
export type PrimitiveRadioItem = RadioItem;

/** Why a radio group's selection changed. */
export type RadioChangeReason = "press" | "keyboard" | "reset" | "imperative";

/** Which arrow pair moves between radios. */
export type PrimitiveRadioOrientation = "horizontal" | "vertical";

/** The keyboard facts a radio-group key needs. */
interface RadioKeyInput {
  readonly key?: string;
  preventDefault(): void;
}

export type PrimitiveRadioOptions = {
  /** Controlled selection. Left out, the group keeps its own. */
  value?: string;
  /** The selection an uncontrolled group starts with. */
  defaultValue?: string;
  disabled?: boolean;
  /** Refuses every selection change while leaving focus movement intact. */
  readOnly?: boolean;
  /** Marks the group invalid for stylesheets and assistive technology. */
  invalid?: boolean;
  /** Blocks a form submit until a radio is chosen. Needs `name`. */
  required?: boolean;
  orientation?: PrimitiveRadioOrientation;
  /** Whether the arrows wrap at the ends or stop there. */
  loop?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /**
   * The host supplies custom content for the drawn mark. A flag, not the
   * content: the kernel has no children, so the adapter puts the host's nodes
   * inside the `indicator` part and the only thing core needs to know is whether
   * that part exists.
   */
  indicator?: boolean;
  /** The radios, in order. */
  items?: readonly PrimitiveRadioItem[];
  /** Form field name; when present each radio renders a hidden radio input. */
  name?: string;
  /** Adapter-owned probe for the reading direction of one keyboard input. */
  directionForKey?: ReadingDirectionProbe;
  /**
   * Reports the next selection and why. `details.cancel()` keeps the current
   * one when the group owns it.
   */
  onChange?: (value: string, details: ChangeDetails<RadioChangeReason>) => void;
};

export type PrimitiveRadioState = {
  /** The selection in effect: the host's when controlled, ours otherwise. */
  value: string;
  /** The radio the user moved to, when it is still a usable item. */
  focus: string | undefined;
  /** Monotonic counter bumped when keyboard or click moves radio focus. */
  focusRequest: number;
  disabled: boolean;
  readOnly: boolean;
  invalid: boolean;
  required: boolean;
  orientation: PrimitiveRadioOrientation;
  loop: boolean;
};

export type PrimitiveRadioApi = {
  /** The chosen value, or "" when nothing is chosen. */
  value(): string;
  /** The value whose radio currently carries the tabindex. */
  focused(): string | undefined;
  /** Chooses a value, reports it and records where focus belongs. With an event, the change reports what that event was. */
  select(value: string, event?: unknown): void;
  /** Moves the tab stop one enabled radio forward or back, and chooses it. */
  step(direction: 1 | -1, event?: unknown): void;
  /** Moves the tab stop to the first or last enabled radio, without selecting. */
  jump(to: "first" | "last"): void;
  /** Returns to `defaultValue`, as a form reset does. */
  reset(): void;
};

/** The radios that can still be chosen, in render order. */
function usableItems(items: readonly PrimitiveRadioItem[]): PrimitiveRadioItem[] {
  return items.filter((item) => item.disabled !== true);
}

/**
 * Which radio carries the tabindex.
 *
 * Priority: the radio the user moved to (if it is still there), then the
 * host's selection, then the first enabled radio. The first fallback is what
 * keeps one tab stop when nothing is selected; the other two keep Home/End from
 * leaving the tab stop on an item that was just removed or disabled.
 */
function resolveRoving(
  items: readonly PrimitiveRadioItem[],
  focus: string | undefined,
  selected: string,
): string | undefined {
  const usable = usableItems(items);
  if (usable.length === 0) {
    return undefined;
  }
  if (focus !== undefined && usable.some((item) => item.value === focus)) {
    return focus;
  }
  if (usable.some((item) => item.value === selected)) {
    return selected;
  }
  return usable[0]?.value;
}

function itemAt(
  items: readonly PrimitiveRadioItem[],
  index: number | undefined,
): PrimitiveRadioItem | undefined {
  return index === undefined ? undefined : items[index];
}

export const radioPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveRadioOptions,
  PrimitiveRadioState,
  PrimitiveRadioApi
>({
  name: "radio",
  defaults: {
    defaultValue: "",
    disabled: false,
    readOnly: false,
    invalid: false,
    required: false,
    orientation: "vertical",
    loop: true,
    label: "",
    indicator: false,
    items: [],
    name: "",
    directionForKey: readDirectionForKey,
  },
  options: {
    value: "string",
    defaultValue: "string",
    disabled: "boolean",
    readOnly: "boolean",
    invalid: "boolean",
    required: "boolean",
    orientation: "string",
    loop: "boolean",
    label: "string",
    indicator: "boolean",
    items: "value",
    name: "string",
    directionForKey: "callback",
    onChange: "callback",
  },
  controlled: ["value"],
  state: (options) => ({
    value: options.value ?? options.defaultValue ?? "",
    focus: undefined,
    focusRequest: 0,
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
    required: options.required === true,
    orientation: options.orientation ?? "vertical",
    loop: options.loop !== false,
  }),
  // `value` is controlled-folded by the kernel; `sync` only carries the flags.
  sync: (options) => ({
    disabled: options.disabled === true,
    readOnly: options.readOnly === true,
    invalid: options.invalid === true,
    required: options.required === true,
    orientation: options.orientation ?? "vertical",
    loop: options.loop !== false,
  }),
  api: ({ get, set, options, emit }) => {
    const items = (): readonly PrimitiveRadioItem[] => options().items ?? [];

    const focus = (value: string | undefined, request = false): void => {
      const current = get();
      if (current.focus !== value || request) {
        set({
          focus: value,
          ...(request ? { focusRequest: current.focusRequest + 1 } : {}),
        });
      }
    };

    const select = (value: string, event?: unknown): void => {
      const current = options();
      if (current.disabled === true) {
        return;
      }
      const item = items().find((entry) => entry.value === value);
      if (item === undefined || item.disabled === true) {
        return;
      }
      if (current.readOnly === true) {
        // Readonly refuses the value but not the roving tab stop: arrows still
        // move focus (and the announcement), they just change nothing.
        focus(value, true);
        return;
      }
      if (get().value !== value) {
        const type = (event as { type?: unknown } | undefined)?.type;
        const details = createDetails<RadioChangeReason>({
          reason: event === undefined ? "imperative" : typeof type === "string" && type.startsWith("key") ? "keyboard" : "press",
          ...(event === undefined ? {} : { event }),
        });
        emit("onChange", value, details);
        if (!details.canceled) {
          set({ value });
        }
      }
      focus(value, true);
    };

    const step = (direction: 1 | -1, event?: unknown): void => {
      const current = options();
      if (current.disabled === true) {
        return;
      }
      const usable = usableItems(items());
      if (usable.length === 0) {
        return;
      }
      const roving = resolveRoving(items(), get().focus, get().value);
      const index = usable.findIndex((item) => item.value === roving);
      let nextIndex: number;
      if (index === -1) {
        nextIndex = direction === 1 ? 0 : usable.length - 1;
      } else {
        nextIndex = index + direction;
        if (nextIndex < 0) {
          nextIndex = current.loop ? usable.length - 1 : 0;
        } else if (nextIndex >= usable.length) {
          nextIndex = current.loop ? 0 : usable.length - 1;
        }
      }
      const target = usable[nextIndex];
      if (target !== undefined) {
        select(target.value, event);
      }
    };

    const jump = (to: "first" | "last"): void => {
      if (options().disabled === true) {
        return;
      }
      const usable = usableItems(items());
      const target = to === "first" ? usable[0] : usable[usable.length - 1];
      if (target !== undefined) {
        focus(target.value, true);
      }
    };

    return {
      value() {
        return get().value;
      },
      focused() {
        return resolveRoving(items(), get().focus, get().value);
      },
      select,
      step,
      jump,
      reset() {
        const value = options().defaultValue ?? "";
        if (get().value === value) {
          return;
        }
        const details = createDetails<RadioChangeReason>({ reason: "reset" });
        emit("onChange", value, details);
        if (!details.canceled) {
          set({ value, focus: undefined });
        }
      },
    };
  },
  slots: (_state, options) => {
    const items = options.items ?? [];
    const orientation = options.orientation ?? "vertical";

    const checkedOf = (
      current: PrimitiveRadioState,
      item: PrimitiveRadioItem,
    ): boolean => item.value === current.value;

    const disabledOf = (
      current: PrimitiveRadioState,
      item: PrimitiveRadioItem,
    ): boolean => current.disabled || item.disabled === true;

    const tabIndexOf = (
      current: PrimitiveRadioState,
      item: PrimitiveRadioItem,
    ): number => {
      if (disabledOf(current, item)) {
        return -1;
      }
      const roving = resolveRoving(items, current.focus, current.value);
      return item.value === roving ? 0 : -1;
    };

    return {
      // The group element: the role, the name and the keyboard path.
      root: {
        tag: "div",
        role: "radiogroup",
        state: (current) => ({
          value: current.value,
          focused: resolveRoving(items, current.focus, current.value),
          disabled: current.disabled,
          readOnly: current.readOnly,
          invalid: current.invalid,
          required: current.required,
          orientation,
          loop: current.loop,
        }),
        attrs: (current): Record<string, AttrValue> => ({
          role: "radiogroup",
          "data-slot": "radio-group",
          "data-part": "group",
          "aria-label": options.label || undefined,
          "aria-disabled": current.disabled ? "true" : undefined,
          "data-orientation": orientation,
          "data-disabled": current.disabled ? "" : undefined,
          "data-readonly": current.readOnly ? "" : undefined,
          "data-invalid": current.invalid ? "" : undefined,
          "aria-readonly": current.readOnly ? "true" : undefined,
          "aria-required": current.required ? "true" : undefined,
          "data-required": current.required ? "" : undefined,
          "aria-invalid": current.invalid ? "true" : undefined,
        }),
        bind: (el, ctx) => {
          const offRoving = bindRovingGroup(el, ctx, {
            role: "radio",
            targetValue: (_s, api) => api.focused(),
            focusRequest: (s) => s.focusRequest,
          });
          const offControl = registerControl(ctx.api, el);
          return () => {
            offRoving();
            offControl();
          };
        },
        on: (_current, _options, ctx) => ({
          keydown: (event: unknown) => {
            const input = event as RadioKeyInput;
            const key = input.key;
            if (typeof key !== "string") {
              return;
            }
            const direction = options.directionForKey?.(event) ?? "ltr";
            const rtl = direction === "rtl";
            let handled = true;
            // Both arrow pairs move in either orientation, as native radios do.
            switch (key) {
              case "ArrowRight":
                ctx.api.step(rtl ? -1 : 1, event);
                break;
              case "ArrowLeft":
                ctx.api.step(rtl ? 1 : -1, event);
                break;
              case "ArrowDown":
                ctx.api.step(1, event);
                break;
              case "ArrowUp":
                ctx.api.step(-1, event);
                break;
              case "Enter": {
                // Enter submits the form, as on a native radio, and never checks.
                const target = (event as { target?: unknown }).target;
                if (target instanceof Element && (event as { repeat?: boolean }).repeat !== true) {
                  submitImplicitly(formOf(target));
                }
                break;
              }
              case "Home":
                ctx.api.jump("first");
                break;
              case "End":
                ctx.api.jump("last");
                break;
              case " ":
              case "Spacebar": {
                const value = ctx.api.focused();
                if (value !== undefined) {
                  ctx.api.select(value, event);
                }
                break;
              }
              default:
                handled = false;
            }
            if (handled) {
              input.preventDefault();
            }
          },
        }),
      },
      // The row: the host's label slot. A click anywhere on it selects the
      // radio, because the dot is a span and has no native activation.
      label: {
        tag: "label",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          const checked = item !== undefined && checkedOf(current, item);
          return {
            value: item?.value ?? "",
            label: item?.label ?? "",
            checked,
            disabled: item !== undefined && disabledOf(current, item),
            state: checked ? "checked" : "unchecked",
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const checked = checkedOf(current, item);
          return {
            "data-slot": "label",
            "data-part": "label",
            "data-state": checked ? "checked" : "unchecked",
            "data-disabled": disabledOf(current, item) ? "" : undefined,
          };
        },
        on: (_current, _options, ctx, at) => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          return { click: (event: unknown) => ctx.api.select(item.value, event) };
        },
      },
      // The control: the dot alone. `[data-slot="radio"]` is what the stylesheet
      // sizes, so the words cannot live inside it.
      radio: {
        tag: "span",
        role: "radio",
        when: (_current, _options, at) => itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          const checked = item !== undefined && checkedOf(current, item);
          return {
            value: item?.value ?? "",
            label: item?.label ?? "",
            checked,
            disabled: item !== undefined && disabledOf(current, item),
            readOnly: current.readOnly,
            invalid: current.invalid,
            tabbable: item !== undefined && tabIndexOf(current, item) === 0,
            state: checked ? "checked" : "unchecked",
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const checked = checkedOf(current, item);
          const disabled = disabledOf(current, item);
          return {
            role: "radio",
            "data-slot": "radio",
            "data-part": "radio",
            "aria-checked": checked ? "true" : "false",
            // The name comes from the label prop, so the icon and description
            // slots beside it never change what the radio is called.
            "aria-label": item.label,
            "aria-disabled": disabled ? "true" : undefined,
            "data-state": checked ? "checked" : "unchecked",
            "data-value": item.value,
            "data-disabled": disabled ? "" : undefined,
            "data-readonly": current.readOnly ? "" : undefined,
            "data-invalid": current.invalid ? "" : undefined,
            "data-checked": checked ? "" : undefined,
            "data-unchecked": checked ? undefined : "",
            "aria-readonly": current.readOnly ? "true" : undefined,
            "aria-invalid": current.invalid ? "true" : undefined,
            // A disabled radio takes no focus, from the keyboard or a click.
            tabindex: disabled ? undefined : item.value === resolveRoving(items, current.focus, current.value) ? 0 : -1,
          };
        },
      },
      // The drawn mark. A custom indicator replaces it for every radio in the
      // group: the mark is the group's chrome, not a value per item.
      indicator: {
        tag: "span",
        when: (_current, _options, at) =>
          options.indicator === true && itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          const checked = item !== undefined && checkedOf(current, item);
          return { checked, state: checked ? "checked" : "unchecked" };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          const checked = item !== undefined && checkedOf(current, item);
          return {
            "aria-hidden": "true",
            "data-indicator": "",
            "data-slot": "radio-indicator",
            "data-part": "indicator",
            "data-state": checked ? "checked" : "unchecked",
          };
        },
      },
      // The icon wrapper: aria-hidden, so the label stays the accessible name.
      icon: {
        tag: "span",
        when: (_current, _options, at) => {
          const item = itemAt(items, at.index);
          return item?.icon !== undefined && item.icon.length > 0;
        },
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          return {
            value: item?.value ?? "",
            checked: item !== undefined && checkedOf(current, item),
          };
        },
        attrs: (): Record<string, AttrValue> => ({ "data-icon": "", "aria-hidden": "true" }),
      },
      // The words. Their own part so a host can place them around the control.
      "label-text": {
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
      // The form value carrier: one hidden radio per item, rendered beside the
      // rows so native radio-group semantics submit the chosen value.
      input: {
        tag: "input",
        when: (_current, _options, at) =>
          (options.name ?? "") !== "" && itemAt(items, at.index) !== undefined,
        state: (current, _options, at) => {
          const item = itemAt(items, at.index);
          return {
            value: item?.value ?? "",
            checked: item !== undefined && checkedOf(current, item),
            disabled: item !== undefined && disabledOf(current, item),
          };
        },
        attrs: (current, _options, at): Record<string, AttrValue> => {
          const item = itemAt(items, at.index);
          if (item === undefined) {
            return {};
          }
          const carrier = formValueCarrier({
            name: options.name ?? "",
            type: "radio",
            value: item.value,
            checked: checkedOf(current, item),
            disabled: disabledOf(current, item),
            slot: "radio-input",
          });
          return {
            ...carrier,
            required: current.required ? true : undefined,
            "data-part": "input",
          };
        },
        bind: (el, ctx) => {
          const input = el as HTMLInputElement;
          return bindFormCarrier(input, {
            focus: () =>
              controlOf(ctx.api)?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus(),
            reset: () => {
              // Every radio hears the reset, and one of them reports it.
              const value = ctx.api.value();
              if (input.value === value || (value === "" && input.value === ctx.options().defaultValue)) {
                ctx.api.reset();
              }
              // The form returned the input to its markup, which a kept choice may not match.
              input.checked = input.value === ctx.api.value();
            },
          });
        },
      },
    };
  },
  agent: {
    actions: {
      select: { args: { value: "string" } },
    },
    contract: ({ api }) => ({
      state: () => {
        const current = api.value();
        return current === "" ? undefined : current;
      },
      restore: (value) => {
        api.select(value);
        return true;
      },
    }),
  },
});

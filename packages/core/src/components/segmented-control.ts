// A segmented control: one choice out of a short row, with a roving tab stop.
//
// It IS a single-choice control, unlike toggle-group: exactly one segment is
// checked, the checked segment carries the tab stop, and moving with the arrows
// changes the choice, not only the focus. That is the radio-group contract, so
// the items are buttons with role=radio and aria-checked rather than pressed
// toggles — a screen reader then announces "checked, 2 of 4" instead of leaving
// the user to infer the exclusivity.
//
// `value` is controlled when present, and the component falls back to its own
// signal when only `defaultValue` is given. Both paths report through
// onChange; the controlled path never writes back, so the host's copy stays
// the single source of truth.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus, RovingOrientation } from "../engines/roving";

/** One segment. */
export interface SegmentedItem {
  /** Reported through onChange; also the stable key. */
  readonly value: string;
  /** Visible text of the segment. */
  readonly label: string;
  readonly disabled?: boolean;
}

export const segmentedControl = defineComponent({
  name: "segmented-control",
  props: {
    /** The selected value when controlled; leave undefined to let the control own it. */
    value: prop.data<string>(),
    /** The starting value when uncontrolled. */
    defaultValue: prop.text(""),
    disabled: prop.boolean(false),
    orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
    /** Accessible name of the group. */
    label: prop.text(""),
    items: prop.list<SegmentedItem>([]),
    /** Reports a new selection. */
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
  },
  setup({ props, signal }) {
    const chosen = signal<string>(props.peek().defaultValue);
    let root: HTMLElement | undefined;
    let engine: RovingFocus | undefined;
    let engineOrientation: RovingOrientation | undefined;

    // The controlled value wins when the host supplied one; the signal only
    // exists for the uncontrolled path and is never consulted then.
    const currentValue = (): string => {
      const p = props.peek();
      return p.value ?? chosen();
    };

    const stopEngine = (): void => {
      engine?.destroy();
      engine = undefined;
      engineOrientation = undefined;
    };

    const syncEngine = (): void => {
      if (!root) {
        return;
      }
      const p = props.peek();
      if (p.disabled) {
        stopEngine();
        return;
      }
      if (engine && engineOrientation !== p.orientation) {
        stopEngine();
      }
      if (!engine) {
        // A radio group wraps: arrowing past the last segment selects the first,
        // which is the behaviour native radio groups have.
        engine = createRovingFocus(root, {
          orientation: p.orientation,
          loop: true,
          onFocus: (item) => select(item.dataset.value ?? ""),
        });
        engineOrientation = p.orientation;
        return;
      }
      engine.refresh();
    };

    const select = (value: string): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const item = p.items.find((candidate) => candidate.value === value);
      if (!item || item.disabled) {
        return;
      }
      if (currentValue() === value) {
        return;
      }
      if (p.value === undefined) {
        chosen.set(value);
      }
      p.onChange?.(value);
    };

    return {
      api: {
        /** The value in effect: the controlled one, or the internal one. */
        get value(): string {
          return currentValue();
        },
        /** Selects a value through the same path a click takes. */
        select(value: string) {
          select(value);
        },
        /** Moves the tab stop and focus without changing the selection. */
        focusItem(value: string) {
          if (props.peek().disabled) {
            return;
          }
          const index = props.peek().items.findIndex((item) => item.value === value);
          if (index === -1) {
            return;
          }
          engine?.focus(index);
        },
      },
      mount(element) {
        root = element;
        syncEngine();
        return () => {
          stopEngine();
          root = undefined;
        };
      },
      view() {
        const p = props();
        const value = p.value ?? chosen();
        const segment = (item: SegmentedItem) => {
          const checked = item.value === value;
          const disabled = p.disabled || item.disabled === true;
          return {
            tag: "button",
            key: item.value,
            attrs: {
              type: "button",
              role: "radio",
              "aria-checked": checked ? "true" : "false",
              "aria-disabled": disabled ? "true" : undefined,
              disabled: disabled ? true : undefined,
              "data-value": item.value,
              "data-slot": "segmented-control-item",
              "data-part": "control-item",
              "data-state": checked ? "checked" : "unchecked",
              "data-disabled": disabled ? "" : undefined,
            },
            on: { click: () => select(item.value) },
            children: [item.label],
          };
        };

        return {
          tag: "div",
          attrs: {
            role: "group",
            "data-slot": "segmented-control",
            "data-part": "control",
            "aria-label": p.label === "" ? undefined : p.label,
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-orientation": p.orientation,
            "data-disabled": p.disabled ? "" : undefined,
            "data-value": value,
            "data-count": p.items.length,
          },
          ref: (element) => {
            if (element instanceof HTMLElement) {
              syncEngine();
            }
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              // Space is the radio-group key; Enter is what a native button does,
              // and both are handled here so the behaviour does not depend on
              // which host is rendering.
              if (event.key !== " " && event.key !== "Enter" && event.key !== "Spacebar") {
                return;
              }
              const target = event.target;
              const item =
                target instanceof Element ? target.closest("button[data-value]") : null;
              if (!(item instanceof HTMLElement) || !root?.contains(item)) {
                return;
              }
              event.preventDefault();
              select(item.dataset.value ?? "");
            },
          },
          children: p.items.map(segment),
        };
      },
    };
  },
});

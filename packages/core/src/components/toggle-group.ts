// A toggle group: a row of toggles with one roving tab stop and one value list.
//
// A single-select toggle group is NOT a radio group, and this component keeps
// that distinction visible rather than papering over it:
//
//   radio group    one choice always, role=radio / aria-checked, arrows move and
//                  select, "none selected" is not a state
//   toggle group   each button is independently pressable (aria-pressed), the
//                  group is only *coordinatised* by type="single": at most one is
//                  pressed and pressing it again leaves none pressed, arrows move
//                  focus without changing the value, and the choice is a set of
//                  toggles rather than a selection
//
// A host that wants radio semantics should use the radio group or the segmented
// control; using this component for that job would announce buttons where a
// choice is expected. The single mode exists for the toolbar-like case — bold,
// italic, underline where the UI is buttons and the state is on/off.
//
// The value is a list for both types, exactly like the accordion's open set: one
// normalisation makes "single" a fact (at most one value) rather than a
// convention a host could break. It is a value, not a machine state, because the
// host may control it and because a machine's state is one value while a group
// holds a set.

import { defineComponent, prop } from "../component";
import type { ResolvedProps } from "../component";
import type { Description } from "../render";

/** One button in the group. */
export interface ToggleGroupItem {
  /** Identity of the button; it is the value the pressed list carries. */
  readonly value: string;
  /** The button's text, and its accessible name. */
  readonly label: string;
  /** A disabled button cannot be pressed or reached with the arrows. */
  readonly disabled?: boolean;
}

/** `single` keeps at most one value pressed; `multiple` keeps a set. */
export type ToggleGroupType = "single" | "multiple";

/**
 * Drops duplicate values and, for `single`, everything after the first.
 *
 * Toggling the pressed button again in single mode produces an empty list rather
 * than a refusal: a toggle can always be turned off, which is the difference
 * between this and a radio group.
 */
export function normalizeValues(
  values: readonly string[],
  type: ToggleGroupType,
): readonly string[] {
  const unique = [...new Set(values)];
  return type === "single" ? unique.slice(0, 1) : unique;
}

const toggleGroupProps = {
  /** The host's pressed values. A present value makes the group controlled. */
  value: prop.data<readonly string[]>(),
  /** What is pressed when the host does not control it. */
  defaultValue: prop.list<string>([]),
  /** Whether one value or a set may be pressed. */
  type: prop.choice(["single", "multiple"], "single"),
  /** Axis of the group, which decides which arrow keys move. */
  orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
  /** Disables every button at once. */
  disabled: prop.boolean(false),
  /** Reports the next pressed list; the host owns what follows. */
  onValueChange: prop.fn<(values: string[]) => void>(),
  /** The buttons, in render order. */
  items: prop.list<ToggleGroupItem>([]),
  /** Accessible name of the group. */
  label: prop.text(""),
};

type ToggleGroupProps = ResolvedProps<typeof toggleGroupProps>;

/**
 * The reading direction of the element a key arrived on. `:dir()` sees the
 * direction the layout actually uses, including one set in CSS; the fallback
 * covers engines without it, where the nearest dir attribute is the best answer.
 */
function isRtl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  try {
    return target.matches(":dir(rtl)");
  } catch {
    return target.closest("[dir=rtl]") !== null;
  }
}

/**
 * The button that carries tabindex=0: the one the user last moved to while it is
 * still reachable, then a pressed one (the state the user is most likely to
 * continue working from), then the first enabled one.
 */
function tabStopOf(
  props: ToggleGroupProps,
  pressed: readonly string[],
  focused: string | undefined,
): string | undefined {
  if (props.disabled) {
    return undefined;
  }
  const enabled = props.items.filter((item) => item.disabled !== true);
  const byFocus = enabled.find((item) => item.value === focused);
  const byPressed = enabled.find((item) => pressed.includes(item.value));
  return (byFocus ?? byPressed ?? enabled[0])?.value;
}

export const toggleGroup = defineComponent({
  name: "toggle-group",
  props: toggleGroupProps,
  setup({ props, signal }) {
    // The uncontrolled copy of the pressed list. Written only while `value` is
    // absent, so a controlled group never renders a value the host did not send.
    const uncontrolled = signal<readonly string[]>(
      normalizeValues(props.peek().defaultValue, props.peek().type),
    );
    // The button the user last moved to; the element map lets the key handler
    // move DOM focus before the flush that rewrites tabindex.
    const focus = signal<string | undefined>(undefined);
    const buttonElements = new Map<string, HTMLElement>();

    const pressedValues = (): readonly string[] => {
      const current = props.peek();
      return normalizeValues(current.value ?? uncontrolled.peek(), current.type);
    };

    const toggleItem = (item: ToggleGroupItem): void => {
      const current = props.peek();
      if (current.disabled || item.disabled === true) {
        return;
      }
      const pressed = normalizeValues(
        current.value ?? uncontrolled.peek(),
        current.type,
      );
      let next: string[];
      if (pressed.includes(item.value)) {
        next = pressed.filter((value) => value !== item.value);
      } else if (current.type === "single") {
        next = [item.value];
      } else {
        next = [...pressed, item.value];
      }
      focus.set(item.value);
      if (current.value === undefined) {
        uncontrolled.set(next);
      }
      current.onValueChange?.(next);
    };

    const moveTo = (value: string): void => {
      focus.set(value);
      buttonElements.get(value)?.focus();
    };

    const onButtonKeyDown = (event: KeyboardEvent, item: ToggleGroupItem): void => {
      const current = props.peek();
      if (current.disabled || item.disabled === true) {
        return;
      }
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        // preventDefault keeps the native button from also firing its click for
        // this press, which would toggle twice.
        event.preventDefault();
        toggleItem(item);
        return;
      }
      const enabled = current.items.filter((entry) => entry.disabled !== true);
      const index = enabled.findIndex((entry) => entry.value === item.value);
      if (index === -1) {
        return;
      }
      const horizontal = current.orientation === "horizontal";
      const rtl = horizontal && isRtl(event.currentTarget);
      const nextKey = horizontal ? (rtl ? "ArrowLeft" : "ArrowRight") : "ArrowDown";
      const previousKey = horizontal ? (rtl ? "ArrowRight" : "ArrowLeft") : "ArrowUp";
      let target: ToggleGroupItem | undefined;
      if (event.key === nextKey) {
        target = enabled[index + 1];
      } else if (event.key === previousKey) {
        target = enabled[index - 1];
      } else if (event.key === "Home") {
        target = enabled[0];
      } else if (event.key === "End") {
        target = enabled[enabled.length - 1];
      } else {
        return;
      }
      // Movement clamps at the ends instead of wrapping, like the accordion:
      // arrows move between buttons (they never change a value), so stopping at
      // the edge is less surprising than jumping across the group.
      if (target === undefined) {
        return;
      }
      event.preventDefault();
      moveTo(target.value);
    };

    return {
      api: {
        /** The pressed values as the component currently renders them. */
        values(): string[] {
          return [...pressedValues()];
        },
        /** Presses or releases one button, exactly as a click on it would. */
        toggle(value: string): void {
          const item = props.peek().items.find((entry) => entry.value === value);
          if (item !== undefined) {
            toggleItem(item);
          }
        },
      },
      view() {
        const current = props();
        const pressed = normalizeValues(current.value ?? uncontrolled(), current.type);
        const stop = tabStopOf(current, pressed, focus());

        const buttonView = (item: ToggleGroupItem): Description => {
          const isPressed = pressed.includes(item.value);
          const disabled = current.disabled || item.disabled === true;
          const state = isPressed ? "on" : "off";
          return {
            tag: "button",
            key: item.value,
            attrs: {
              type: "button",
              // aria-pressed, never aria-checked: these are toggles, and a
              // radio group is a different component with different semantics.
              "aria-pressed": isPressed ? "true" : "false",
              "aria-disabled": disabled ? "true" : undefined,
              "data-state": state,
              "data-disabled": disabled ? "" : undefined,
              "data-value": item.value,
              tabindex: stop === item.value ? 0 : -1,
            },
            on: {
              click: () => toggleItem(item),
              keydown: (event) => {
                if (event instanceof KeyboardEvent) {
                  onButtonKeyDown(event, item);
                }
              },
            },
            ref: (element) => {
              if (element instanceof HTMLElement) {
                buttonElements.set(item.value, element);
              } else {
                buttonElements.delete(item.value);
              }
            },
            children: [item.label],
          };
        };

        return {
          tag: "div",
          attrs: {
            role: "group",
            "aria-orientation": current.orientation,
            "aria-label": current.label || undefined,
            "data-orientation": current.orientation,
            "data-type": current.type,
            "data-disabled": current.disabled ? "" : undefined,
          },
          children: current.items.map(buttonView),
        };
      },
    };
  },
});

// A toggle: one button, two states, and the native activation path.
//
// Pressed and unpressed are the machine's two states. The machine's state is
// only the uncontrolled fallback: when the host passes `pressed` the value is
// the prop, and the `set` event copies it into the graph so the two agree.
//
// There is deliberately no keydown handler. Enter and Space on a native button
// already produce a click, and a handler that also toggled on those keys would
// either double-toggle a real browser or invent a second activation path to keep
// in sync. The tests therefore click, which is the event both paths converge on.
//
// The icon is decorative whenever the button has another name: with a label the
// text is the name, so the icon is wrapped in an aria-hidden span. An icon-only
// toggle has no label to lean on, and its content becomes the name — unless the
// host names it through `ariaLabel` or `labelledBy`, which add an accessible
// name without inventing visible text. The label prop stays the visible text.
//
// @stable — follows semver.

import { defineComponent, prop, propSlot } from "../component";
import type { Slots } from "../component";
import type { Child } from "../render";

/** The states of the button. */
export type ToggleStates = "off" | "on";

/** What the host and a press can ask for. */
export interface ToggleEvents {
  /** A click on the button; the state swaps. */
  press: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { pressed: boolean };
}

/** The machine carries no context: the state name is the whole truth. */
type NoContext = Record<never, never>;

export const toggle = defineComponent({
  name: "toggle",
  props: {
    /** The host's value. A present value makes the toggle controlled. */
    pressed: prop.data<boolean>(),
    /** What is pressed when the host does not control it. */
    defaultPressed: prop.boolean(false),
    /** Refuses every press. */
    disabled: prop.boolean(false),
    /** The button's visible text, and its accessible name. */
    label: prop.text(""),
    /** An accessible name for an icon-only toggle. */
    ariaLabel: prop.text(""),
    /** Names the toggle from another element, for a label owned by the host. */
    labelledBy: prop.text(""),
    /** Decorative content shown before the label. */
    icon: prop.list<Child>([]),
    /** Reports the next value; the host owns what follows. */
    onChange: prop.fn<(pressed: boolean) => void>().aliasedAs("onPressedChange"),
  },
  setup({ props, scope, machine }) {
    // The icon part is the `icon` slot's node, so an adapter that owns React
    // nodes mounts them there rather than converting them.
    const slots: Slots = {};
    const m = machine<ToggleStates, NoContext, ToggleEvents>({
      initial: props.peek().defaultPressed ? "on" : "off",
      create: () => ({}),
      states: {
        off: {
          on: {
            press: {
              guard: () => !props.peek().disabled,
              to: "on",
              effect: () => {
                props.peek().onChange?.(true);
              },
            },
            set: {
              // A host value equal to the current state is not a transition, so
              // re-rendering with the same prop announces nothing.
              guard: (_context, event) => event.pressed,
              to: "on",
            },
          },
        },
        on: {
          on: {
            press: {
              guard: () => !props.peek().disabled,
              to: "off",
              effect: () => {
                props.peek().onChange?.(false);
              },
            },
            set: {
              guard: (_context, event) => !event.pressed,
              to: "off",
            },
          },
        },
      },
    });

    // The one crossing from the controlled prop into the graph. Guarded
    // transitions make it cheap: a props change that does not change the value
    // is refused, so this cannot run the state back and forth.
    scope.effect(() => {
      const controlled = props().pressed;
      if (controlled !== undefined) {
        m.send("set", { pressed: controlled });
      }
    });

    const press = (): void => {
      m.send("press", undefined);
    };

    return {
      slots,
      api: {
        /** Whether the button is pressed right now. */
        get pressed(): boolean {
          return props.peek().pressed ?? m.state() === "on";
        },
        /** Presses, exactly as a click would. */
        press,
        /** The host's channel: sets the value regardless of the disabled prop. */
        setPressed(pressed: boolean): void {
          m.send("set", { pressed });
        },
      },
      view() {
        const current = props();
        const pressed = current.pressed ?? m.state() === "on";
        const state = pressed ? "on" : "off";
        return {
          tag: "button",
          attrs: {
            type: "button",
            "data-slot": "toggle",
            "data-part": "toggle",
            "aria-pressed": pressed ? "true" : "false",
            "aria-label": current.ariaLabel || undefined,
            "aria-labelledby": current.labelledBy || undefined,
            // Both attributes are written: the native one takes the button out
            // of the tab order and stops the click, aria-disabled says why.
            disabled: current.disabled ? true : undefined,
            "aria-disabled": current.disabled ? "true" : undefined,
            "data-state": state,
            "data-disabled": current.disabled ? "" : undefined,
          },
          on: {
            click: () => press(),
          },
          children: [
            current.icon.length > 0
              ? propSlot(slots, "icon", {
                  tag: "span",
                  attrs: {
                    "data-icon": "",
                    "data-slot": "toggle-icon",
                    "data-part": "icon",
                    "aria-hidden":
                      current.label || current.ariaLabel || current.labelledBy
                        ? "true"
                        : undefined,
                  },
                  children: [...current.icon],
                })
              : undefined,
            current.label,
          ],
        };
      },
    };
  },
});

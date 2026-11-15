// A switch: a two-state control that takes effect immediately.
//
// It is a `button[role=switch]`, not a native checkbox with a switch costume:
// the APG switch pattern is a button, its state is `aria-checked`, and its
// activation key is Space — Enter must do nothing, which is the one place a
// button's native activation has to be suppressed.
//
// Disabled switches stay focusable-but-not-tabbable (`aria-disabled` +
// `tabindex=-1`), the pattern the button component uses for the same reason: a
// switch that becomes disabled under the pointer should not throw focus away.
//
// `label` is visible text, so an icon-only switch would have no name at all.
// `ariaLabel` names it without inventing visible text, and `labelledBy` lets the
// name come from a shared element (a form row's label, say). A visible label
// stays the text content; the two attributes only supply the accessible name.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

export type SwitchState = "on" | "off";

const switchControl = defineComponent({
  name: "switch",
  props: {
    /** Controlled checked state. Left out, the switch keeps its own. */
    checked: prop.data<boolean>(),
    defaultChecked: prop.boolean(false),
    disabled: prop.boolean(false),
    label: prop.text(""),
    /** An accessible name for an icon-only switch. */
    ariaLabel: prop.text(""),
    /** Names the switch from another element, for a label owned by the host. */
    labelledBy: prop.text(""),
    name: prop.text(""),
    value: prop.text(""),
    onCheckedChange: prop.fn<(checked: boolean) => void>(),
  },
  setup({ props, signal }) {
    let root: HTMLButtonElement | undefined;

    const internal = signal(props.peek().checked ?? props.peek().defaultChecked);
    const readChecked = (): boolean => props.peek().checked ?? internal.peek();

    const toggle = (): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const next = !readChecked();
      internal.set(next);
      p.onCheckedChange?.(next);
    };

    return {
      api: {
        checked(): boolean {
          return readChecked();
        },
        toggle,
        focus() {
          root?.focus();
        },
      },
      mount(element) {
        root = element instanceof HTMLButtonElement ? element : undefined;
        return () => {
          root = undefined;
        };
      },
      view() {
        const p = props();
        const checked = p.checked ?? internal();
        const state: SwitchState = checked ? "on" : "off";
        const thumb: Description = {
          tag: "span",
          attrs: { "aria-hidden": "true", "data-thumb": "", "data-state": state },
        };
        const text: Description | null = p.label
          ? { tag: "span", attrs: { "data-label": "" }, children: [p.label] }
          : null;
        return {
          tag: "button",
          attrs: {
            type: "button",
            role: "switch",
            "aria-checked": checked ? "true" : "false",
            // The visible label stays the text content; these are the two other
            // channels a host can name the control through.
            "aria-label": p.ariaLabel || undefined,
            "aria-labelledby": p.labelledBy || undefined,
            name: p.name || undefined,
            value: p.value || undefined,
            "aria-disabled": p.disabled ? "true" : undefined,
            tabindex: p.disabled ? -1 : 0,
            "data-state": state,
            "data-disabled": p.disabled ? "" : undefined,
          },
          on: {
            click: () => toggle(),
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              if (event.key === " " || event.key === "Spacebar") {
                event.preventDefault();
                toggle();
                return;
              }
              if (event.key === "Enter") {
                // APG: the switch pattern toggles on Space only, so the native
                // button activation on Enter is suppressed rather than handled.
                event.preventDefault();
              }
            },
          },
          children: [thumb, text],
        };
      },
    };
  },
});

export { switchControl as switch };

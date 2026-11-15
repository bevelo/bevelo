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
//
// Form association: a button that is not a submitter never contributes to a
// form submission, so `name`/`value` on the visible button would be dead
// props. The value is carried by a hidden checkbox rendered inside the control
// whenever a name is given — one root element, one control to style, and the
// value a form reads is the checked state the switch shows. The hidden input is
// a companion, not a second control: it is hidden from the accessibility tree,
// out of the tab order, and disabled with the switch so a disabled switch
// submits nothing. It sits inside the control but inside no `<label>` wrapper —
// this component adds no label element of its own, so a click has exactly one
// activation path (the button's toggle) and the checkbox is only ever read by
// form submission.

import { defineComponent, prop } from "../component";
import type { Child, Description } from "../render";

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
    /** Custom content for the moving mark, replacing the built-in thumb. It
     * renders inside a `span[data-indicator][aria-hidden=true]` wrapper in place
     * of the `span[data-thumb]` the stylesheet draws and animates, so an icon or
     * an SVG can be the thumb without becoming part of the switch's name. */
    indicator: prop.list<Child>([]),
    /** Names the switch from another element, for a label owned by the host. */
    labelledBy: prop.text(""),
    /** Form field name. A named switch renders a hidden checkbox with this name
     * inside the control, so the on state is part of a form submission. */
    name: prop.text(""),
    /** The submitted value while the switch is on. Omitted, the checkbox keeps
     * the HTML default ("on"). */
    value: prop.text(""),
    onChange: prop.fn<(checked: boolean) => void>().aliasedAs("onCheckedChange"),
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
      p.onChange?.(next);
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
        // The mark: the built-in thumb, or the host's content in the shared
        // indicator hook. Custom content *replaces* the thumb rather than sitting
        // beside it, because "an icon instead of a thumb" is the request; the
        // track and the travel rules stay the host's to style.
        //
        // The mark is also the switch's one named part: `data-part="thumb"` on
        // the element the component already draws, whatever it holds. There is no
        // track element to mark — the stylesheet draws the track as the button's
        // ::before — so the row keeps no marker and hosts reach it as the root.
        const mark: Description =
          p.indicator.length > 0
            ? {
                tag: "span",
                attrs: {
                  "aria-hidden": "true",
                  "data-indicator": "",
                  "data-part": "thumb",
                  "data-state": state,
                },
                children: [...p.indicator],
              }
            : {
                tag: "span",
                attrs: {
                  "aria-hidden": "true",
                  "data-thumb": "",
                  "data-part": "thumb",
                  "data-state": state,
                },
              };
        const text: Description | null = p.label
          ? { tag: "span", attrs: { "data-label": "" }, children: [p.label] }
          : null;
        // The form value. Rendered only when the host names the control: without
        // a name a checkbox submits nothing, so the element would be noise.
        // `value` is omitted rather than empty when the host gives none, which
        // leaves the HTML default ("on") in place of an empty string.
        const formValue: Description | null =
          p.name === ""
            ? null
            : {
                tag: "input",
                attrs: {
                  type: "checkbox",
                  hidden: true,
                  "aria-hidden": "true",
                  tabindex: -1,
                  name: p.name,
                  value: p.value === "" ? undefined : p.value,
                  checked,
                  disabled: p.disabled ? true : undefined,
                  "data-form-value": "",
                },
              };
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
            // No name/value here: a type=button element does not submit, so the
            // only form-carrying node is the hidden input above.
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
          children: [mark, text, formValue],
        };
      },
    };
  },
});

export { switchControl as switch };

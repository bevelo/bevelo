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
// Two host shapes, and the label is what picks between them:
//
// - `label` given (our convenience form): the root is a
//   `label[data-slot="label"]` carrying the visible words, and the switch is a
//   `button[role=switch][data-slot="switch"]` beside it that contains only the
//   moving mark. The ported reference stylesheet sizes `[data-slot="switch"]`
//   to the 38x22 track and expects the text to live in the label, so the text
//   has to be outside the button or the track rule clips it.
// - `label` empty (the reference form): the control is the root and the host
//   owns the text, as in `<label data-slot="label">Wi-Fi <Switch/></label>`.
//   The host's content for the track is the `indicator` prop.
//
// The shape is a creation-time choice: the runtime refuses a root tag change, so
// a `label` that appears or disappears later keeps the shape the instance was
// built with (the same rule the checkbox's button/native shape follows).
//
// `ariaLabel` names an icon-only switch without inventing visible text, and
// `labelledBy` lets the name come from a shared element (a form row's label,
// say). A visible label stays the label element; the two attributes only supply
// the accessible name and are written on the control.
//
// Form association: a button that is not a submitter never contributes to a
// form submission, so `name`/`value` on the visible button would be dead
// props. The value is carried by a hidden checkbox rendered inside the control
// whenever a name is given — one control to style, and the value a form reads is
// the checked state the switch shows. The hidden input is a companion, not a
// second control: it is hidden from the accessibility tree, out of the tab
// order, and disabled with the switch so a disabled switch submits nothing. It
// sits inside the control but inside no extra `<label>` wrapper — in the
// convenience shape the label is the root, and a click on it reaches the button
// through the label's own activation, so there is exactly one activation path.
//
// @stable — follows semver.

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
    /** Refuses every toggle while staying focusable and announcing the value. */
    readOnly: prop.boolean(false),
    /** Marks the control invalid for stylesheets and assistive technology. */
    invalid: prop.boolean(false),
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
    let control: HTMLButtonElement | undefined;

    // The shape the instance was built with. A host that composes its own label
    // gets the control as the root; one that passes `label` gets the label row.
    const labelled = props.peek().label !== "";

    const internal = signal(props.peek().checked ?? props.peek().defaultChecked);
    const readChecked = (): boolean => props.peek().checked ?? internal.peek();

    const toggle = (): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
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
          control?.focus();
        },
      },
      mount(element) {
        control =
          element instanceof HTMLButtonElement
            ? element
            : (element.querySelector<HTMLButtonElement>('[role="switch"]') ?? undefined);
        return () => {
          control = undefined;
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
        // the element the component already draws, whatever it holds.
        const mark: Description =
          p.indicator.length > 0
            ? {
                tag: "span",
                attrs: {
                  "aria-hidden": "true",
                  "data-indicator": "",
                  "data-part": "thumb",
                  "data-slot": "switch-thumb",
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
                  "data-slot": "switch-thumb",
                  "data-state": state,
                },
              };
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
                  "data-slot": "switch-input",
                },
              };
        // The control alone: the track the reference stylesheet clamps to 38x22,
        // holding only the moving mark (and the form companion). No label text
        // lives in here in either shape, which is what lets the track rule hold.
        const button: Description = {
          tag: "button",
          attrs: {
            type: "button",
            role: "switch",
            "data-slot": "switch",
            // The track is a part only when it is not the root: in the
            // reference shape the root *is* the track, and a root carries no
            // part marker.
            "data-part": labelled ? "switch" : undefined,
            "aria-checked": checked ? "true" : "false",
            // The label element in the convenience shape names the control
            // implicitly; these are the two other channels a host can use.
            "aria-label": p.ariaLabel || undefined,
            "aria-labelledby": p.labelledBy || undefined,
            // No name/value here: a type=button element does not submit, so the
            // only form-carrying node is the hidden input above.
            "aria-disabled": p.disabled ? "true" : undefined,
            tabindex: p.disabled ? -1 : 0,
            "data-state": state,
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "aria-readonly": p.readOnly ? "true" : undefined,
            "aria-invalid": p.invalid ? "true" : undefined,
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
          children: [mark, formValue],
        };

        if (!labelled) {
          return button;
        }

        // The convenience shape: the label is the row, the switch is the track.
        // The text is a `[data-label]` span so the label keeps the hook a host
        // styles, and the state mirrors onto the row so a stylesheet can paint
        // the whole line (the row is what a disabled switch greys out).
        return {
          tag: "label",
          attrs: {
            "data-slot": "label",
            "data-state": state,
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
          },
          children: [
            { tag: "span", attrs: { "data-label": "" }, children: [p.label] },
            button,
          ],
        };
      },
    };
  },
});

export { switchControl as switch };
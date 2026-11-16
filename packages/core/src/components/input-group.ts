// An input group: a control with an addon on either side and an optional trailing
// button.
//
// The group does not create the input. It lays out the control the host puts in
// the content slot, because a group that also owned the input's props would be a
// second input component with its own value, type and validation surface — and the
// host already has one (input, native-select, textarea, or its own field). The
// rejected alternative was to wrap input unconditionally: the group would then
// reject every other control, and a search field that wants a native select beside
// it would need a third component.
//
// The trailing button is the real button component, mounted into the group's own
// node, so its pending, disabled and keyboard behaviour are not re-implemented.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop } from "../component";
import type { Slots } from "../component";
import type { Child } from "../render";
import { button } from "./button";

type ButtonInstance = ReturnType<typeof button>;

export const inputGroup = defineComponent({
  name: "input-group",
  props: {
    /** Text before the control (a currency sign, a scheme). */
    addonStart: prop.text(""),
    /** Text after the control and before the button. */
    addonEnd: prop.text(""),
    /** The trailing button's words; no button is rendered when empty. */
    buttonLabel: prop.text(""),
    buttonDisabled: prop.boolean(false),
    /** The group's accessible name, when the control inside has none. */
    label: prop.text(""),
    disabled: prop.boolean(false),
    invalid: prop.boolean(false),
    /** The host's control, placed in the content slot. */
    children: prop.list<Child>([]),
    onButtonClick: prop.fn<(event: Event | undefined) => void>(),
  },
  setup({ props, scope }) {
    const slots: Slots = {};
    let host: HTMLElement | undefined;
    let child: ButtonInstance | undefined;
    const hostRef = (element: Element | null): void => {
      host = element instanceof HTMLElement ? element : undefined;
    };

    const syncChild = (): void => {
      const p = props.peek();
      if (host === undefined) {
        return;
      }
      if (p.buttonLabel === "") {
        // Disposing a hosted instance releases its listeners and effects but does
        // not remove the element, because the node belongs to whoever appended it
        // -- here, this component.
        child?.element.remove();
        child?.dispose();
        child = undefined;
        return;
      }
      const next = {
        label: p.buttonLabel,
        disabled: p.buttonDisabled || p.disabled,
        onClick: (event: Event | undefined) => props.peek().onButtonClick?.(event),
      };
      if (child === undefined) {
        child = button(next);
        host.append(child.element);
        return;
      }
      child.update(next);
    };

    scope.effect(() => {
      props();
      syncChild();
    });

    return {
      slots,
      view() {
        const p = props();
        return {
          tag: "div",
          attrs: {
            role: "group",
            "aria-label": p.label === "" ? undefined : p.label,
            "data-slot": "input-group",
            "data-disabled": p.disabled ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
          },
          children: [
            p.addonStart === ""
              ? null
              : {
                  tag: "span",
                  attrs: {
                    "data-slot": "input-group-addon",
                    "data-part": "addon-start",
                    "data-align": "inline-start",
                  },
                  children: [p.addonStart],
                },
            {
              tag: "div",
              attrs: {
                "data-slot": "input-group-control",
                "data-part": "control",
                // No box of its own: the host's control must lay out as a direct
                // child of the group, or the addons and the control would not
                // share a flex row.
                style: "display: contents",
              },
              children: [contentSlot(slots, "content", "div"), ...p.children],
            },
            p.addonEnd === ""
              ? null
              : {
                  tag: "span",
                  attrs: {
                    "data-slot": "input-group-addon",
                    "data-part": "addon-end",
                    "data-align": "inline-end",
                  },
                  children: [p.addonEnd],
                },
            {
              tag: "span",
              attrs: {
                "data-slot": "input-group-button",
                "data-part": "button",
                style: "display: contents",
              },
              ref: hostRef,
            },
          ],
        };
      },
      mount() {
        syncChild();
        return () => {
          child?.dispose();
          child = undefined;
          host = undefined;
        };
      },
    };
  },
});

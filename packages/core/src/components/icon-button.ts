// An icon-only button.
//
// It is a button, not a second button: the instance hosts the real button
// component and writes the three facts a button has no prop for — its accessible
// name, its size and its pressed state. Anything a button does (pending, error,
// form submission, keyboard activation) therefore behaves exactly as it does
// everywhere else. The rejected alternative was a second component with its own
// press machine, which is the copy this kit keeps deleting.
//
// The wrapper owns no box (display: contents): an icon button is placed in a
// toolbar by its own geometry, and a div around a button would break the toolbar's
// rule that its children are controls.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop } from "../component";
import type { Slots } from "../component";
import type { Child } from "../render";
import { button } from "./button";

type ButtonInstance = ReturnType<typeof button>;

export const iconButton = defineComponent({
  name: "icon-button",
  props: {
    /** The accessible name. An icon has none of its own. */
    label: prop.text(""),
    /** The glyph, as a description the kit's icon set produces. */
    children: prop.list<Child>([]),
    size: prop.choice(["sm", "md", "lg"] as const, "md"),
    variant: prop.choice(["ghost", "outline", "secondary"] as const, "ghost"),
    /** Whether the button is currently pressed, for a toggle in a toolbar. */
    active: prop.boolean(false),
    disabled: prop.boolean(false),
    type: prop.choice(["button", "submit", "reset"] as const, "button"),
    onClick: prop.fn<(event: Event | undefined) => void>().aliasedAs("onPress"),
  },
  setup({ props, scope }) {
    // The button's own content slot, published as this component's: an adapter
    // portals React content there, so an icon written as JSX lands inside the
    // button rather than being refused as content a description cannot hold.
    const slots: Slots = {};
    let host: HTMLElement | undefined;
    let child: ButtonInstance | undefined;
    // A stable ref: a fresh function per render would dispose the hosted button
    // on every patch.
    const hostRef = (element: Element | null): void => {
      host = element instanceof HTMLElement ? element : undefined;
    };

    /** The attributes a button has no prop for, written onto the element it
     * owns. Written after each patch, because a prop change must reach them. */
    const writeAttributes = (): void => {
      const element = child?.element;
      if (element === undefined) {
        return;
      }
      const p = props.peek();
      if (p.label === "") {
        element.removeAttribute("aria-label");
      } else {
        element.setAttribute("aria-label", p.label);
      }
      // Deliberately not a data-slot: the hosted button already wrote "button" there, and
      // overwriting it would take away the button's own styles — an icon button would lose the
      // thing it is a variant of. The wrapper marks the variant instead (data-icon-button), and
      // the button keeps its own slot, size and variant.
      element.setAttribute("data-size", p.size);
      element.setAttribute("data-variant", p.variant);
      if (p.active) {
        element.setAttribute("aria-pressed", "true");
        element.setAttribute("data-active", "");
      } else {
        element.removeAttribute("aria-pressed");
        element.removeAttribute("data-active");
      }
    };

    const syncChild = (): void => {
      if (host === undefined) {
        return;
      }
      const p = props.peek();
      const next = {
        disabled: p.disabled,
        type: p.type,
        children: p.children,
        onClick: (event: Event | undefined) => props.peek().onClick?.(event),
      };
      if (child === undefined) {
        child = button(next);
        host.append(child.element);
        slots.content = child.slots?.content;
        writeAttributes();
        return;
      }
      child.update(next);
      writeAttributes();
    };

    scope.effect(() => {
      // Props are read before the guard so a change while unmounted keeps the
      // effect subscribed.
      props();
      syncChild();
    });

    return {
      slots,
      api: {
        press(): void {
          child?.api.press();
        },
        get pending(): boolean {
          return child?.api.pending ?? false;
        },
        get error(): unknown {
          return child?.api.error;
        },
        focus(): void {
          child?.element.focus();
        },
      },
      view() {
        const p = props();
        return {
          tag: "div",
          attrs: {
            "data-slot": "icon-button-wrapper",
            "data-icon-button": "",
            "data-size": p.size,
            "data-variant": p.variant,
            "data-disabled": p.disabled ? "" : undefined,
            style: "display: contents",
          },
          children: [{ tag: "span", attrs: { "data-icon-button-host": "", style: "display: contents" }, ref: hostRef }],
        };
      },
      mount() {
        syncChild();
        return () => {
          child?.dispose();
          child = undefined;
          host = undefined;
          slots.content = undefined;
        };
      },
    };
  },
});

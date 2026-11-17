// A sidebar: a collapsible navigation shell.
//
// The shell owns the open state and the landmark; the host owns everything in it
// and the control that toggles it, because the toggle lives in a header the shell
// does not render. api.toggle() reports the change, and a keyboard shortcut is the
// host's to bind: this kit's components take the document as a parameter, so a
// global Cmd+B binding inside a component would be the one global it forbids.
// The rejected alternative was the reference's provider that binds that shortcut
// itself and keeps the state in a cookie, which is two globals in a component.
//
// A collapsed offcanvas sidebar is hidden and inert rather than moved off screen:
// a nav that is still in the tab order behind the edge of the window is a keyboard
// trap nobody can see. Collapsed-to-icons keeps the content mounted, because there
// the links are still on screen; the stylesheet hides their labels.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop } from "../component";
import type { Slots } from "../component";
import type { Child } from "../render";

export type SidebarStates = "expanded" | "collapsed";

export interface SidebarEvents {
  open: undefined;
  close: undefined;
  toggle: undefined;
  set: { open: boolean };
}

export const sidebar = defineComponent({
  name: "sidebar",
  props: {
    /** The host's value. A present value makes the shell controlled. */
    open: prop.data<boolean>(),
    defaultOpen: prop.boolean(true),
    onOpenChange: prop.fn<(open: boolean) => void>(),
    /** The nav landmark's name. */
    label: prop.text("Navigation"),
    side: prop.choice(["left", "right"] as const, "left"),
    /** What collapsing means: gone off canvas, or narrowed to icons. */
    collapsible: prop.choice(["offcanvas", "icon"] as const, "offcanvas"),
    /** The host's navigation content, after the content slot. */
    children: prop.list<Child>([]),
  },
  setup({ props, machine, scope }) {
    const slots: Slots = {};
    const m = machine<SidebarStates, Record<never, never>, SidebarEvents>({
      initial: props.peek().defaultOpen ? "expanded" : "collapsed",
      create: () => ({}),
      states: {
        expanded: {
          on: {
            close: {
              to: "collapsed",
              effect: () => props.peek().onOpenChange?.(false),
            },
            toggle: {
              to: "collapsed",
              effect: () => props.peek().onOpenChange?.(false),
            },
            set: {
              guard: (_context, event) => !event.open,
              to: "collapsed",
            },
          },
        },
        collapsed: {
          on: {
            open: {
              to: "expanded",
              effect: () => props.peek().onOpenChange?.(true),
            },
            toggle: {
              to: "expanded",
              effect: () => props.peek().onOpenChange?.(true),
            },
            set: {
              guard: (_context, event) => event.open,
              to: "expanded",
            },
          },
        },
      },
    });

    const isOpen = (): boolean => props.peek().open ?? m.state() === "expanded";

    // A controlled value arrives through props, so the graph follows it here
    // rather than in the view: a view that sent events would turn a render into
    // a transition. The transition carries no report, because the host is the
    // one who just said what the value is.
    scope.effect(() => {
      const open = props().open;
      if (open !== undefined) {
        m.send("set", { open });
      }
    });

    return {
      slots,
      api: {
        open(): void {
          m.send("open", undefined);
        },
        close(): void {
          m.send("close", undefined);
        },
        toggle(): void {
          m.send("toggle", undefined);
        },
        isOpen,
      },
      view() {
        const p = props();
        const open = isOpen();
        const state: SidebarStates = open ? "expanded" : "collapsed";
        // Only offcanvas collapsing takes the nav out of the tree: icon mode keeps
        // its links on screen, so hiding them would hide the only navigation.
        const hidden = !open && p.collapsible === "offcanvas";
        return {
          tag: "aside",
          attrs: {
            "data-slot": "sidebar",
            "data-part": "sidebar",
            "data-state": state,
            "data-side": p.side,
            "data-collapsible": p.collapsible,
          },
          children: [
            {
              tag: "nav",
              attrs: {
                "aria-label": p.label === "" ? undefined : p.label,
                "data-slot": "sidebar-nav",
                "data-part": "nav",
                "data-state": state,
                hidden: hidden ? true : undefined,
                inert: hidden ? true : undefined,
              },
              children: [
                contentSlot(slots, "content", "div"),
                ...p.children,
              ],
            },
          ],
        };
      },
    };
  },
});

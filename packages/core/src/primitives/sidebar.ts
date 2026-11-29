// A sidebar: a collapsible navigation shell, headless.
//
// The legacy component (components/sidebar.ts) owns a state machine and a view.
// This primitive keeps the same public contract without either: `collapsed` is
// derived from one boolean, the landmark's attributes are slots, and the host
// places every element — the shell's `<aside>`, the `<nav>` inside it and the
// content the host writes there.
//
// What is preserved from the view-based component:
//
// - `open` is controlled when present; `defaultOpen` (default true) seeds the
//   uncontrolled case. A controlled shell follows the host's value without
//   reporting it back, because the host is the one who just said what it is.
// - `open()`/`close()`/`toggle()` report through `onOpenChange` only when the
//   request would change the state: opening an open shell is a no-op, exactly
//   as the machine's `expanded` state had no `open` transition.
// - A collapsed offcanvas shell hides and inerts the nav (a nav still in the tab
//   order behind the edge of a window is a keyboard trap nobody can see);
//   collapsed-to-icons keeps the content mounted, because there the links are
//   still on screen and the stylesheet hides their labels.
// - The nav is the labelled landmark; an empty label drops `aria-label` rather
//   than announcing a blank name.
//
// `data-part="sidebar"` on the root is also published as a separate `sidebar`
// part: the legacy composition surface read parts from the `data-part`
// attributes, and `SidebarSurface` was the element the root renders. Keeping the
// part means that surface can be rebuilt without the host writing the
// attributes.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";

/** Which way the shell collapses. */
export type PrimitiveSidebarCollapsible = "offcanvas" | "icon";

/** Which edge the shell sits on. */
export type PrimitiveSidebarSide = "left" | "right";

export type PrimitiveSidebarOptions = {
  /** The host's value. A present value makes the shell controlled. */
  open?: boolean;
  /** The uncontrolled starting state. Defaults to open. */
  defaultOpen?: boolean;
  /** Reports a committed open/close; the host owns what follows while controlled. */
  onOpenChange?: (open: boolean) => void;
  /** The nav landmark's name. Empty leaves the landmark unnamed. */
  label?: string;
  side?: PrimitiveSidebarSide;
  /** What collapsing means: gone off canvas, or narrowed to icons. */
  collapsible?: PrimitiveSidebarCollapsible;
};

export type PrimitiveSidebarState = {
  /** Whether the shell is open. Controlled by `open` when the host supplies it. */
  open: boolean;
};

export type PrimitiveSidebarApi = {
  /** Opens an open shell: a no-op that reports nothing. */
  open(): void;
  /** Closes a closed shell: a no-op that reports nothing. */
  close(): void;
  /** Flips the state and reports the result. */
  toggle(): void;
  /** The state in effect, the controlled prop included. */
  isOpen(): boolean;
};

function openOf(options: PrimitiveSidebarOptions): boolean {
  // `defaultOpen` defaults to true: a sidebar is navigation, and navigation the
  // host did not ask to close is meant to be reachable.
  return options.open ?? options.defaultOpen !== false;
}

function collapsibleOf(
  options: PrimitiveSidebarOptions,
): PrimitiveSidebarCollapsible {
  return options.collapsible === "icon" ? "icon" : "offcanvas";
}

function sideOf(options: PrimitiveSidebarOptions): PrimitiveSidebarSide {
  return options.side === "right" ? "right" : "left";
}

/**
 * Only offcanvas collapsing takes the nav out of the tree: icon mode keeps its
 * links on screen, so hiding them would hide the only navigation.
 */
function hiddenOf(
  options: PrimitiveSidebarOptions,
  open: boolean,
): boolean {
  return !open && collapsibleOf(options) === "offcanvas";
}

export const sidebarPrimitive = definePrimitive<
  PrimitiveSidebarOptions,
  PrimitiveSidebarState,
  PrimitiveSidebarApi
>({
  name: "sidebar",
  defaults: {
    defaultOpen: true,
    label: "Navigation",
    side: "left",
    collapsible: "offcanvas",
  },
  options: {
    open: "boolean",
    defaultOpen: "boolean",
    onOpenChange: "callback",
    label: "string",
    side: "string",
    collapsible: "string",
  },
  // The host's value is the shell's state while it is supplied.
  controlled: ["open"],
  state: (options) => ({ open: openOf(options) }),
  api: ({ get, set, emit }) => ({
    open() {
      // The machine's `expanded` state had no `open` transition, so an open
      // request on an open shell reported nothing.
      if (get().open) {
        return;
      }
      // A controlled shell refuses the write (the field is latched) and still
      // reports, so the host decides whether the panel moves.
      set({ open: true });
      emit("onOpenChange", true);
    },
    close() {
      if (!get().open) {
        return;
      }
      set({ open: false });
      emit("onOpenChange", false);
    },
    toggle() {
      const next = !get().open;
      set({ open: next });
      emit("onOpenChange", next);
    },
    isOpen() {
      return get().open;
    },
  }),
  slots: (_state, options) => {
    const label = options.label ?? "";
    const side = sideOf(options);
    const collapsible = collapsibleOf(options);

    /** The shell's own attributes; `root` and `sidebar` are the same element. */
    const surfaceAttrs = (open: boolean): Record<string, AttrValue> => ({
      "data-slot": "sidebar",
      "data-part": "sidebar",
      "data-state": open ? "expanded" : "collapsed",
      "data-side": side,
      "data-collapsible": collapsible,
    });

    const surfaceState = (open: boolean): Record<string, unknown> => ({
      open,
      state: open ? "expanded" : "collapsed",
      side,
      collapsible,
    });

    return {
      root: {
        tag: "aside",
        state: (current) => surfaceState(current.open),
        attrs: (current) => surfaceAttrs(current.open),
      },
      // The same element, named as the part the composition surface publishes.
      sidebar: {
        tag: "aside",
        state: (current) => surfaceState(current.open),
        attrs: (current) => surfaceAttrs(current.open),
      },
      nav: {
        tag: "nav",
        state: (current) => ({
          open: current.open,
          state: current.open ? "expanded" : "collapsed",
          hidden: hiddenOf(options, current.open),
        }),
        attrs: (current): Record<string, AttrValue> => {
          const hidden = hiddenOf(options, current.open);
          return {
            "aria-label": label === "" ? undefined : label,
            "data-slot": "sidebar-nav",
            "data-part": "nav",
            "data-state": current.open ? "expanded" : "collapsed",
            // Hidden rather than off screen: the element keeps its identity, and
            // `inert` takes its links out of the tab order and the a11y tree.
            hidden: hidden ? true : undefined,
            inert: hidden ? true : undefined,
          };
        },
      },
    };
  },
});

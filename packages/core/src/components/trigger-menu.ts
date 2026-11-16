// A trigger button that opens a menu: the three lines most hosts were writing.
//
// This is a wrapper, not a second implementation. The panel, its items, its
// keyboard contract, its layers and its positioning all belong to ./menu, which
// is mounted as a real instance into a host div and patched as the props change
// — the same technique date-picker uses to host the calendar. Anything a host
// can do with a menu it can do with the panel inside here, because it is the
// same component.
//
// Decisions worth naming:
//
// - The menu element is portalled by menu itself and then moved into the host
//   div. It stays an overlay (fixed positioning, its own layer) while living in
//   the wrapper's subtree, which is what lets Escape from inside the panel reach
//   the wrapper's handler before the platform's document listener.
// - The anchor is the trigger button, so the panel is positioned against it and
//   a press on it is left to the trigger's own click instead of closing and
//   reopening the panel in one gesture.
// - The trigger owns no machine of its own: it mirrors what the hosted menu
//   reports, so aria-expanded and data-state cannot disagree with what is on
//   screen. A controlled "open" prop is passed straight through, and the mirror
//   is only used for the uncontrolled case.
// - Escape closes and returns focus to the trigger. That is the one close the
//   wrapper performs itself: focus would otherwise be left in a panel that no
//   longer exists. A close by selection returns focus too, because the command
//   was chosen from the trigger; a close by an outside press does not, because
//   the pointer already went somewhere else.
// - The wrapper forwards "closeOnSelect", "hoverDelay" and "schedule" rather
//   than hard-coding them, because they are properties of the menu it hosts:
//   suppressing the close-on-select and injecting a test clock are exactly the
//   things a host of the panel would configure. "disabled" is the trigger's own
//   state, so it is announced as aria-disabled and blocks opening (not closing).
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { instanceIdFor, lazyInstanceId } from "../id";
import { PLACEMENTS } from "../engines/positioning";
import type { Description } from "../render";
import { menu } from "./menu";
import type { MenuItem } from "./menu";
import type { Schedule } from "./tooltip";

type MenuInstance = ReturnType<typeof menu>;

/** The first command the panel can focus: the menu's own roving contract. */
const FIRST_ITEM = '[role^="menuitem"]:not([aria-disabled="true"])';

export const triggerMenu = defineComponent({
  name: "trigger-menu",
  props: {
    /** Visible text of the button. */
    triggerLabel: prop.text("Menu"),
    /** Commands, separators, groups and submenus, passed to the hosted menu. */
    items: prop.list<MenuItem>([]),
    /** Preferred side for the panel; flips when there is no room. */
    placement: prop.choice(PLACEMENTS, "bottom-start"),
    /** Accessible name of the panel; defaults to the trigger label. */
    label: prop.text(""),
    /** Reports an activated item by id. */
    onSelect: prop.fn<(id: string) => void>(),
    /** The host's value. A present value makes the trigger controlled. */
    open: prop.data<boolean>(),
    /** What is open when the host does not control it. */
    defaultOpen: prop.boolean(false),
    /** Reported whenever the open value changes. */
    onOpenChange: prop.fn<(open: boolean) => void>(),
    /** Whether choosing a command closes the panel. */
    closeOnSelect: prop.boolean(true),
    /** How long a hover waits before a submenu opens, in milliseconds. */
    hoverDelay: prop.number(120),
    /** The clock hover intent and typeahead run on. Defaults to setTimeout. */
    schedule: prop.fn<Schedule>(),
    /** A disabled trigger is announced and cannot be focused away, but never
     * opens the panel. */
    disabled: prop.boolean(false),
    /** The trigger button's id. Pass it for a stable id in server-rendered
     * output; generated when absent. */
    id: prop.text(""),
  },
  setup({ props, scope, signal }) {
    // The mirror exists for the uncontrolled case only: it is what
    // aria-expanded reads, and it starts from defaultOpen so the first paint
    // agrees with the menu's own initial state.
    const mirrored = signal<boolean>(props.peek().defaultOpen);
    // Lazy, so a host id consumes no counter value.
    const autoId = lazyInstanceId("trigger-menu");
    let button: HTMLButtonElement | undefined;
    let host: HTMLElement | undefined;
    let child: MenuInstance | undefined;
    // Stable ref callbacks: a per-render function would be a new identity on
    // every patch, and the renderer would call it with null and then the
    // element, disposing the hosted menu for no reason.
    const buttonRef = (element: Element | null): void => {
      button = element instanceof HTMLButtonElement ? element : undefined;
    };
    const hostRef = (element: Element | null): void => {
      host = element instanceof HTMLElement ? element : undefined;
    };
    // Set before a close the wrapper initiated, so focus goes back to the
    // trigger exactly then (and not after an outside press).
    let returnFocus = false;

    const isOpen = (): boolean => {
      const p = props.peek();
      // Read, not peek: the view depends on the mirror, so an uncontrolled
      // open has to schedule a render for aria-expanded and data-state.
      return p.open ?? mirrored();
    };

    const disposeChild = (): void => {
      child?.dispose();
      child = undefined;
    };

    const focusTrigger = (): void => {
      if (button?.isConnected) {
        button.focus();
      }
    };

    /**
     * Re-asserts the hosted menu's initial focus once the wrapper is in the
     * document.
     *
     * The menu applies its opening focus while its panel is still under the
     * layer root. Moving the panel into this wrapper's host is a remove plus an
     * insert, which blurs it, and the wrapper itself is built detached, so a
     * second focus attempt in mount would be a no-op. One microtask later the
     * host has placed the wrapper: focus lands on the first command before the
     * frame paints. The guard keeps a panel that closed in the meantime (or a
     * host that never attached the element) untouched.
     */
    const restoreInitialFocus = (): (() => void) => {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled || !isOpen()) {
          return;
        }
        const panel = child?.element;
        if (!panel || !panel.isConnected) {
          return;
        }
        const active = panel.ownerDocument.activeElement;
        if (active !== null && panel.contains(active)) {
          return;
        }
        panel.querySelector<HTMLElement>(FIRST_ITEM)?.focus();
      });
      return () => {
        cancelled = true;
      };
    };

    const close = (): void => {
      if (!isOpen()) {
        return;
      }
      returnFocus = true;
      if (child) {
        child.api.close();
      }
    };

    const isDisabled = (): boolean => props.peek().disabled;

    const toggle = (): void => {
      if (!child) {
        return;
      }
      if (isOpen()) {
        // Closing stays allowed while disabled: a stuck panel is worse than a
        // trigger that cannot reopen.
        returnFocus = false;
        child.api.close();
        return;
      }
      if (isDisabled()) {
        return;
      }
      returnFocus = false;
      child.api.open();
    };

    const syncChild = (): void => {
      const p = props.peek();
      if (!host) {
        return;
      }
      const nextProps = {
        anchor: () => button,
        items: p.items,
        placement: p.placement,
        label: p.label === "" ? p.triggerLabel : p.label,
        closeOnSelect: p.closeOnSelect,
        hoverDelay: p.hoverDelay,
        schedule: p.schedule,
        open: p.open,
        defaultOpen: p.defaultOpen,
        onSelect: (id: string): void => {
          returnFocus = true;
          props.peek().onSelect?.(id);
        },
        onOpenChange: (open: boolean): void => {
          mirrored.set(open);
          props.peek().onOpenChange?.(open);
          if (!open && returnFocus) {
            returnFocus = false;
            focusTrigger();
          }
        },
      };
      if (child === undefined) {
        child = menu(nextProps);
        host.append(child.element);
        return;
      }
      child.update(nextProps);
    };

    scope.effect(() => {
      // Props are read before the guard so a change while unmounted still
      // leaves the effect subscribed; syncChild itself is a no-op without a host.
      props();
      syncChild();
    });

    // A controlled value that arrives later has to move the mirror too, or the
    // uncontrolled aria-expanded would keep the value it had at mount.
    scope.effect(() => {
      const p = props();
      if (p.open !== undefined) {
        mirrored.set(p.open);
      }
    });

    return {
      api: {
        open(): void {
          if (isDisabled()) {
            return;
          }
          returnFocus = false;
          child?.api.open();
        },
        close(): void {
          close();
        },
        toggle,
        isOpen,
        /** The hosted menu, for a host that needs the panel itself. */
        menu(): MenuInstance | undefined {
          return child;
        },
        focus(): void {
          focusTrigger();
        },
      },
      view() {
        const p = props();
        const open = isOpen();
        const buttonDescription: Description = {
          tag: "button",
          attrs: {
            type: "button",
            id: instanceIdFor(props.peek().id, autoId),
            "aria-haspopup": "menu",
            "aria-expanded": open ? "true" : "false",
            // A disabled trigger stays focusable and announced (the kit's
            // convention for disabled controls), so aria-disabled is the state,
            // not the native attribute.
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-disabled": p.disabled ? "" : undefined,
            "data-state": open ? "open" : "closed",
          },
          ref: buttonRef,
          on: {
            click: (event) => {
              event.preventDefault();
              toggle();
            },
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
                return;
              }
              // The contract is the same in jsdom and in a browser, and a real
              // button would otherwise turn the key into a second click.
              event.preventDefault();
              toggle();
            },
          },
          children: [p.triggerLabel],
        };
        return {
          tag: "div",
          attrs: {
            "data-trigger-menu": "",
            "data-state": open ? "open" : "closed",
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || event.key !== "Escape") {
                return;
              }
              if (!isOpen()) {
                return;
              }
              // Before the platform's document listener: the panel is inside
              // this wrapper, so the wrapper is the innermost component that
              // can name what Escape closed.
              event.preventDefault();
              close();
            },
          },
          children: [
            buttonDescription,
            { tag: "div", attrs: { "data-menu-host": "" }, ref: hostRef },
          ],
        };
      },
      mount() {
        // The refs ran while the element tree was created, so the host is
        // already known; this call is what creates the hosted menu.
        syncChild();
        // An initially-open panel loses the focus it applied before it was
        // placed; see restoreInitialFocus.
        const cancelInitialFocus = isOpen() ? restoreInitialFocus() : undefined;
        return () => {
          cancelInitialFocus?.();
          disposeChild();
          button = undefined;
          host = undefined;
        };
      },
    };
  },
});
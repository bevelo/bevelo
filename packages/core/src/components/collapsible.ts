// A collapsible: one trigger, one panel, and the smallest correct disclosure.
//
// This is the one component in the batch whose interaction is a machine. "Open"
// and "closed" are two states with a named transition between them, a disabled
// trigger is a guard on that transition, and the machine refuses a second
// transition mid-commit — the graph is the specification. The value still comes
// from props when the host controls it (`open` wins over the machine's state),
// so the host never fights a second copy of its own state: the machine's state
// is only the uncontrolled fallback, kept in step by the `set` event.
//
// The panel is unmounted while closed rather than hidden. Closed content in the
// DOM has to be hidden from assistive technology and can still be found by
// find-in-page; a host that wants to animate the close asks for the panel to
// stay by rendering it itself. The id wiring (`-trigger`, `-panel`) is the same
// pair the accordion uses. `aria-controls` is written only while the panel is
// mounted: a reference that does not resolve is a broken relationship, and the
// panel is unmounted while closed (a host that wants it kept asks for that by
// rendering the content itself).
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { instanceIdFor, lazyInstanceId } from "../id";
import type { Child } from "../render";

/** The states of the disclosure. */
export type CollapsibleStates = "closed" | "open";

/** What the trigger and the host can ask for. */
export interface CollapsibleEvents {
  /** A press on the trigger: open closes, closed opens. */
  toggle: undefined;
  /** The host's controlled value arriving as a prop. */
  set: { open: boolean };
}

/** The machine carries no context: the state name is the whole truth. */
type NoContext = Record<never, never>;

const collapsibleProps = {
  /** The host's value. A present value makes the disclosure controlled. */
  open: prop.data<boolean>(),
  /** What is open when the host does not control it. */
  defaultOpen: prop.boolean(false),
  /** Refuses every press. */
  disabled: prop.boolean(false),
  /** Presentation variant. The reference authors `data-variant` on the element:
   * "card" frames the whole disclosure and is written on the root, "ghost" is a
   * bare trigger style and is written on the trigger as well. "default" writes
   * nothing. */
  variant: prop.choice(["default", "card", "ghost"], "default"),
  /** Reports the next value; the host owns what follows. */
  onOpenChange: prop.fn<(open: boolean) => void>(),
  /** The trigger's text. */
  label: prop.text(""),
  /** The panel's content. */
  children: prop.list<Child>([]),
  /** Id prefix for the trigger and panel ids. Pass `id` for a stable id in
   * server-rendered output; it is generated from a counter when absent.
   * Rendering two collapsibles with the same id is a host error — ids must be
   * unique in a document. */
  id: prop.text(""),
};

export const collapsible = defineComponent({
  name: "collapsible",
  props: collapsibleProps,
  setup({ props, scope, machine }) {
    // Allocated on first use, so a host-supplied id consumes no counter value.
    const autoId = lazyInstanceId("collapsible");
    const idPrefix = (): string => instanceIdFor(props.peek().id, autoId);

    const m = machine<CollapsibleStates, NoContext, CollapsibleEvents>({
      initial: props.peek().defaultOpen ? "open" : "closed",
      create: () => ({}),
      states: {
        closed: {
          on: {
            toggle: {
              // A disabled trigger does not transition: no pending, no report.
              guard: () => !props.peek().disabled,
              to: "open",
              effect: () => {
                props.peek().onOpenChange?.(true);
              },
            },
            set: {
              // Only a value that differs is a transition; a host re-rendering
              // with the same value must not announce a change.
              guard: (_context, event) => event.open,
              to: "open",
            },
          },
        },
        open: {
          on: {
            toggle: {
              guard: () => !props.peek().disabled,
              to: "closed",
              effect: () => {
                props.peek().onOpenChange?.(false);
              },
            },
            set: {
              guard: (_context, event) => !event.open,
              to: "closed",
            },
          },
        },
      },
    });

    // The uncontrolled state is the machine's; the controlled state is the
    // prop. This effect is the one crossing: it copies the prop into the graph
    // so both states agree, and it runs for any props change, not only for
    // `open` (sending the same value is a refused transition).
    scope.effect(() => {
      const controlled = props().open;
      if (controlled !== undefined) {
        m.send("set", { open: controlled });
      }
    });

    const isOpen = (): boolean => props.peek().open ?? m.state() === "open";

    const toggle = (): void => {
      m.send("toggle", undefined);
    };

    const onTriggerKeyDown = (event: Event): void => {
      if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
        return;
      }
      if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
        return;
      }
      // preventDefault keeps the native button from also firing its click for
      // this press, which would toggle twice.
      event.preventDefault();
      toggle();
    };

    return {
      api: {
        /** What is open right now. */
        get open(): boolean {
          return isOpen();
        },
        /** Toggles, exactly as a press on the trigger would. */
        toggle,
        /** The host's channel: opens or closes regardless of the disabled prop. */
        setOpen(open: boolean): void {
          m.send("set", { open });
        },
      },
      view() {
        const current = props();
        const open = current.open ?? m.state() === "open";
        const prefix = idPrefix();
        const triggerId = prefix + "-trigger";
        const panelId = prefix + "-panel";
        const state = open ? "open" : "closed";
        return {
          tag: "div",
          attrs: {
            "data-slot": "collapsible",
            "data-part": "collapsible",
            "data-state": state,
            "data-variant": current.variant === "default" ? undefined : current.variant,
            "data-disabled": current.disabled ? "" : undefined,
          },
          children: [
            {
              tag: "button",
              attrs: {
                type: "button",
                "data-slot": "collapsible-trigger",
                "data-part": "trigger",
                id: triggerId,
                "aria-expanded": open ? "true" : "false",
                "aria-controls": open ? panelId : undefined,
                // Both the native attribute and aria-disabled are written: one
                // answers "can I press it", the other "will it be announced".
                disabled: current.disabled ? true : undefined,
                "aria-disabled": current.disabled ? "true" : undefined,
                "data-state": state,
                "data-variant": current.variant === "ghost" ? "ghost" : undefined,
                "data-disabled": current.disabled ? "" : undefined,
              },
              on: {
                click: () => toggle(),
                keydown: onTriggerKeyDown,
              },
              children: [current.label],
            },
            open
              ? {
                  tag: "div",
                  attrs: {
                    "data-slot": "collapsible-panel",
                    "data-part": "panel",
                    id: panelId,
                    role: "region",
                    "aria-labelledby": triggerId,
                    "data-state": "open",
                  },
                  children: [...current.children],
                }
              : undefined,
          ],
        };
      },
    };
  },
});

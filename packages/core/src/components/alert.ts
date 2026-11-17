// An alert: a message in a bordered surface, which can be dismissed.
//
// The role follows the severity, because the two kinds of message are different
// promises: an error or a warning interrupts the reader (role=alert, assertive),
// while an informational or success note waits its turn (role=status, polite).
// The rejected alternative is the reference's one role=alert for every variant,
// which makes a "Saved" note interrupt a screen reader mid-word.
//
// Dismissal is the component's own state and it is final: a dismissed alert is
// hidden and stays hidden, and the host decides when to mount a new one. The
// alternative — a press that toggles the alert back — would mean a message that
// reopens by pressing the close button twice.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop, propSlot } from "../component";
import type { Slots } from "../component";
import type { Child, Description } from "../render";

export const ALERT_VARIANTS = ["info", "success", "warning", "destructive"] as const;

export type AlertVariant = (typeof ALERT_VARIANTS)[number];

export type AlertStates = "visible" | "dismissed";

export interface AlertEvents {
  dismiss: { source: "button" | "programmatic" };
}

export const alert = defineComponent({
  name: "alert",
  props: {
    variant: prop.choice(ALERT_VARIANTS, "info"),
    /** The headline. */
    title: prop.text(""),
    /** The sentence under the headline; children is the rich form. */
    description: prop.text(""),
    /** Content nodes; they follow the content slot. */
    children: prop.list<Child>([]),
    /** An icon or other leading content. */
    leading: prop.list<Child>([]),
    /** Renders a close button. Without a handler it still dismisses. */
    dismissible: prop.boolean(false),
    /** The close button's accessible name. */
    closeLabel: prop.text("Dismiss"),
    /** Reported once, when the alert leaves. */
    onDismiss: prop.fn<() => void>(),
  },
  setup({ props, machine }) {
    const slots: Slots = {};
    const m = machine<AlertStates, Record<never, never>, AlertEvents>({
      initial: "visible",
      create: () => ({}),
      states: {
        visible: {
          on: {
            dismiss: {
              to: "dismissed",
              effect: () => {
                props.peek().onDismiss?.();
              },
            },
          },
        },
        // Dismissed declares no events: the graph says an alert cannot come
        // back, rather than a handler checking a flag.
        dismissed: {},
      },
    });

    return {
      slots,
      api: {
        dismiss(): void {
          m.send("dismiss", { source: "programmatic" });
        },
        get dismissed(): boolean {
          return m.state() === "dismissed";
        },
      },
      view() {
        const p = props();
        const dismissed = m.state() === "dismissed";
        const urgent = p.variant === "warning" || p.variant === "destructive";
        const close: Description | null = p.dismissible
          ? {
              tag: "button",
              attrs: {
                type: "button",
                "data-slot": "alert-close",
                "data-part": "close",
                "aria-label": p.closeLabel === "" ? undefined : p.closeLabel,
              },
              on: {
                click: () => m.send("dismiss", { source: "button" }),
              },
              children: [
                { tag: "span", attrs: { "aria-hidden": "true" }, children: ["\u00d7"] },
              ],
            }
          : null;

        const title: Description | null =
          p.title === ""
            ? null
            : {
                tag: "div",
                attrs: { "data-slot": "alert-title", "data-part": "title" },
                children: [p.title],
              };
        const description: Description | null =
          p.description === ""
            ? null
            : {
                tag: "div",
                attrs: { "data-slot": "alert-description", "data-part": "description" },
                children: [p.description],
              };

        return {
          tag: "div",
          // A dismissed alert stays mounted and hidden, so the patch keeps its
          // nodes instead of removing a subtree the host may still be holding.
          attrs: {
            role: urgent ? "alert" : "status",
            "aria-live": urgent ? "assertive" : "polite",
            "data-slot": "alert",
            "data-variant": p.variant,
            "data-state": dismissed ? "dismissed" : "visible",
            hidden: dismissed ? true : undefined,
          },
          children: [
            // The leading region is the node the leading slot fills: propSlot
            // records it on instance.slots so an adapter can mount React nodes
            // in it, and writes nothing else into the description.
            p.leading.length === 0
              ? null
              : propSlot(slots, "leading", {
                  tag: "div",
                  attrs: {
                    "data-slot": "alert-icon",
                    "data-part": "icon",
                    "aria-hidden": "true",
                  },
                  children: [...p.leading],
                }),
            contentSlot(slots, "content", "div"),
            ...p.children,
            title,
            description,
            close,
          ],
        };
      },
    };
  },
});

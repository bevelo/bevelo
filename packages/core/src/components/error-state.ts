// An error state: what the user sees when a read failed, and the one control that
// can help.
//
// It is the empty state's layout with an assertive live region and a retry, and it
// borrows the layout from empty-state rather than repeating it, so the two screens
// cannot drift. The rejected alternative was a tone prop on empty-state: a prop
// that changes the role, the live region and the presence of a button is three
// decisions wearing one name.
//
// role=alert because this is the one status that was not there a moment ago: it
// appeared because something the user did failed, and that is exactly what an
// assertive region is for.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { contentSlot, defineComponent, prop } from "../component";
import type { Slots } from "../component";
import type { Child } from "../render";
import { statusScreen } from "./empty-state";

export const errorState = defineComponent({
  name: "error-state",
  props: {
    title: prop.text("Something went wrong"),
    description: prop.text(""),
    /** 1..6; anything else is clamped into the range. */
    headingLevel: prop.number(2),
    icon: prop.list<Child>([]),
    /** The retry button's words; it is rendered whenever a handler is given. */
    retryLabel: prop.text("Try again"),
    onRetry: prop.fn<() => void>(),
    /** Further controls, after the retry. */
    action: prop.list<Child>([]),
    children: prop.list<Child>([]),
  },
  setup({ props }) {
    const slots: Slots = {};
    return {
      slots,
      view() {
        const p = props();
        const retry: Child[] =
          p.onRetry === undefined
            ? [...p.action]
            : [
                {
                  tag: "button",
                  attrs: {
                    type: "button",
                    "data-slot": "error-state-retry",
                    "data-part": "retry",
                    "aria-label": p.retryLabel === "" ? undefined : p.retryLabel,
                  },
                  on: { click: () => props.peek().onRetry?.() },
                  children: [p.retryLabel],
                },
                ...p.action,
              ];
        return {
          tag: "div",
          attrs: {
            role: "alert",
            "aria-live": "assertive",
            "data-slot": "error-state",
            "data-part": "error",
          },
          children: statusScreen({
            prefix: "error-state",
            title: p.title,
            description: p.description,
            headingLevel: p.headingLevel,
            icon: p.icon,
            action: retry,
            children: p.children,
            slot: contentSlot(slots, "content", "div"),
            slots,
          }),
        };
      },
    };
  },
});

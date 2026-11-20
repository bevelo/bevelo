// A button: one activation path, an optional async action, and the ARIA for
// both. It is the first component on the new runtime and it exercises all of
// it — props with defaults, a two-state machine, a promise that moves the
// machine, and a description that reflects the state.
//
// The keyboard path has one exception: a native button with type=submit/reset
// keeps its own Enter/Space activation, because only that native click submits
// (or resets) the form it belongs to. Synthesising the press there would call
// preventDefault and swallow the submission (bug #7).
//
// @stable — follows semver.

import { contentSlot, defineComponent, prop } from "../component";
import type { Slots } from "../component";
import type { Child } from "../render";

/** How a press was made, and the event behind it. */
export interface PressDetails {
  readonly event: Event | undefined;
  readonly source: "mouse" | "keyboard" | "programmatic";
}

export type ButtonStates = "idle" | "pending";

export interface ButtonEvents {
  press: { event: Event | undefined; source: PressDetails["source"] };
  settle: { ok: boolean; error?: unknown };
}

export interface ButtonContext {
  /** What the last press failed with; cleared by the next press. */
  error: unknown;
}

function pressSource(event: Event | undefined): PressDetails["source"] {
  if (!event) {
    return "programmatic";
  }
  if (event instanceof KeyboardEvent) {
    return "keyboard";
  }
  return event.type === "click" ? "mouse" : "programmatic";
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PromiseLike<unknown>).then === "function"
  );
}

export const button = defineComponent({
  name: "button",
  props: {
    disabled: prop.boolean(false),
    /** Keeps a disabled button focusable and announced via aria-disabled. */
    focusableWhenDisabled: prop.boolean(false),
    /** What a native button does in a form. */
    type: prop.choice(["button", "submit", "reset"], "button"),
    /** The material: five neutral key faces plus two flat styles. */
    variant: prop.choice(
      ["primary", "secondary", "tertiary", "ghost", "text"] as const,
      "secondary",
    ),
    /** Text when the host passes no children. */
    label: prop.text(""),
    /** Content nodes; composition is by description, not by slot names. */
    children: prop.list<Child>([]),
    /** Runs on activation. A returned promise makes the button pending. */
    onClick: prop.fn<(event: Event | undefined, details: PressDetails) => unknown>().aliasedAs("onPress"),
  },
  setup({ props, machine }) {
    // The host's content lives in a slot inside the button: a React host portals
    // its JSX there, a custom element moves its light-DOM children in. The slot
    // comes first, so the label or the description children follow it.
    const slots: Slots = {};
    const m = machine<ButtonStates, ButtonContext, ButtonEvents>({
      initial: "idle",
      create: () => ({ error: undefined }),
      states: {
        idle: {
          on: {
            press: {
              // A disabled button does not transition, so pressing it changes
              // nothing at all — no pending, no error, no announcement.
              guard: () => !props.peek().disabled,
              to: "pending",
              assign: () => ({ error: undefined }),
              effect: (_context, event, send) => {
                let result: unknown;
                try {
                  result = props.peek().onClick?.(event.event, {
                    event: event.event,
                    source: event.source,
                  });
                } catch (error) {
                  send("settle", { ok: false, error });
                  return;
                }
                if (!isThenable(result)) {
                  send("settle", { ok: true });
                  return;
                }
                result.then(
                  () => send("settle", { ok: true }),
                  (error: unknown) => send("settle", { ok: false, error }),
                );
              },
            },
          },
        },
        pending: {
          on: {
            // Only settling is declared: a press while pending is refused by
            // the graph, not by an if statement in a handler.
            settle: {
              to: "idle",
              assign: (_context, event) =>
                event.ok ? { error: undefined } : { error: event.error },
            },
          },
        },
      },
    });

    const press = (event?: Event) => {
      m.send("press", { event, source: pressSource(event) });
    };

    return {
      slots,
      api: {
        press,
        get pending() {
          return m.state() === "pending";
        },
        get error() {
          return m.context().error;
        },
      },
      view() {
        const p = props();
        const pending = m.state() === "pending";
        const disabled = p.disabled;
        return {
          tag: "button",
          attrs: {
            type: p.type,
            "data-slot": "button",
            // The native attribute takes the button out of the tab order and
            // stops a form submitting through it; aria-disabled says the same
            // thing out loud, and both are present because they answer
            // different questions.
            disabled: disabled && !p.focusableWhenDisabled ? true : undefined,
            "aria-disabled": disabled ? "true" : undefined,
            "aria-busy": pending ? "true" : undefined,
            "data-state": pending ? "pending" : disabled ? "disabled" : "idle",
            "data-pending": pending ? "" : undefined,
            "data-disabled": disabled ? "" : undefined,
            "data-variant": p.variant,
          },
          on: {
            click: (event) => press(event),
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent)) {
                return;
              }
              // A native button turns Enter and Space into a click itself.
              if (event.key !== "Enter" && event.key !== " ") {
                return;
              }
              // A submit/reset button must keep that native path: claiming the
              // key would suppress the click that submits (or resets) the form.
              // The click handler above still reports the press when it lands.
              const p = props.peek();
              if (p.type === "submit" || p.type === "reset") {
                return;
              }
              event.preventDefault();
              press(event);
            },
          },
          // Slot first: host content, then the description channel the schema
          // still accepts (an explicit list, else the label fallback).
          children: [
            contentSlot(slots, "content", "span"),
            ...(p.children.length > 0 ? p.children : [p.label]),
          ],
        };
      },
    };
  },
});

// An accordion: a list of disclosures sharing one open set and one roving tab stop.
//
// The open set is a *value*, not an interaction mode: `value` (controlled) or
// `defaultValue` (uncontrolled) decides what is open and every gesture reports
// the next set through `onValueChange`. A machine per item was the alternative
// and it was rejected twice over: a machine's state is one value while an
// accordion holds a set, and an item's events mean the same thing whether it is
// open or closed, so there is no state-dependent event graph to write down. The
// guide's open/closed machine rule describes one disclosure; collapsible.ts is
// that component.
//
// Focus is the one thing this component owns on its own. It is a value too
// (`focus`) rather than a machine state: it moves on keys without opening
// anything, and the flush that rewrites tabindex comes a microtask after the key,
// so the handler focuses the element it already has instead of the one the next
// render would find.
//
// Each trigger sits inside an `<hN>` (`headingLevel`, default 3) so the sections
// appear in landmark navigation. The heading is a wrapper only: the button still
// owns the open state and is what the panel's `aria-labelledby` points at.

import { defineComponent, prop } from "../component";
import type { ResolvedProps } from "../component";
import type { Child, Description } from "../render";

/** One disclosure in the accordion. */
export interface AccordionItem {
  /** Identity of the item; it is the value the open set carries. */
  readonly value: string;
  /** The trigger's text. */
  readonly label: string;
  /** A disabled item cannot be opened, closed or reached with the arrows. */
  readonly disabled?: boolean;
  /** The panel's content. */
  readonly content?: readonly Child[];
}

/** `single` keeps one item open at a time; `multiple` keeps a set. */
export type AccordionType = "single" | "multiple";

// Ids are what the ARIA wiring hangs on: a trigger names its panel and a panel
// names its trigger. A host-supplied id wins; otherwise the instance gets one
// from a counter, because ids must be unique in a document and stable for the
// instance's life. A counter is deterministic — unlike time or randomness — so a
// render sequence stays reproducible; a host that renders the same tree twice
// (server, then hydration) should pass `id`.
//
// A host that renders the same tree on the server and then hydrates it should
// pass `id` for a stable id in server-rendered output. Without it the counter is
// the only source, and a server render and the hydration that follows it need
// not agree on the value. Two accordions that share an id are a host error — ids
// must be unique in a document, so deriving them from one shared prefix only
// works for one of the two.
let instances = 0;
function nextId(): string {
  instances += 1;
  return `accordion-${instances}`;
}

/**
 * Drops duplicate values and, for `single`, everything after the first.
 *
 * Hosts drive the open set through a list for both types; the normalisation is
 * what makes "single" a fact instead of a convention a host could break.
 */
export function normalizeOpen(
  values: readonly string[],
  type: AccordionType,
): readonly string[] {
  const unique = [...new Set(values)];
  return type === "single" ? unique.slice(0, 1) : unique;
}

const accordionProps = {
  /** The host's open set. A present value makes the accordion controlled. */
  value: prop.data<readonly string[]>(),
  /** What is open when the host does not control it. */
  defaultValue: prop.list<string>([]),
  /** Whether several items may be open at once. */
  type: prop.choice(["single", "multiple"], "single"),
  /** In single mode, whether the open item may be closed again. */
  collapsible: prop.boolean(true),
  /** Disables every trigger at once. */
  disabled: prop.boolean(false),
  /** Heading level around each trigger, clamped to 1..6; APG expects a heading
   * so the sections appear in landmark navigation. */
  headingLevel: prop.number(3),
  /** Keeps a closed panel in the DOM, marked `hidden`, for CSS animation. */
  keepMounted: prop.boolean(false),
  /** Reports the next open set; the host owns what follows. */
  onValueChange: prop.fn<(values: string[]) => void>(),
  /** The disclosures, in render order. */
  items: prop.list<AccordionItem>([]),
  /** Id prefix for the trigger and panel ids. Pass `id` for a stable id in
   * server-rendered output; it is generated from a counter when absent.
   * Rendering two accordions with the same id is a host error — ids must be
   * unique in a document. */
  id: prop.text(""),
};

type AccordionProps = ResolvedProps<typeof accordionProps>;

/**
 * The heading tag around a trigger. A host number is clamped instead of trusted:
 * `<h7>` is not an element, and an out-of-range level would silently produce a
 * plain div wrapper with no heading semantics.
 */
function headingTag(level: number): string {
  const whole = Number.isFinite(level) ? Math.floor(level) : 3;
  return "h" + String(Math.min(6, Math.max(1, whole)));
}

function isEnabled(props: AccordionProps, item: AccordionItem): boolean {
  return !props.disabled && item.disabled !== true;
}

/**
 * The item that carries tabindex=0: the one the user last moved to while it is
 * still reachable, then an open item (the thing a keyboard user is most likely
 * to want), then the first enabled one. A closed accordion still needs a way in.
 */
function tabStopOf(
  props: AccordionProps,
  open: readonly string[],
  focused: string | undefined,
): string | undefined {
  if (props.disabled) {
    return undefined;
  }
  const enabled = props.items.filter((item) => item.disabled !== true);
  const byFocus = enabled.find((item) => item.value === focused);
  const byOpen = enabled.find((item) => open.includes(item.value));
  return (byFocus ?? byOpen ?? enabled[0])?.value;
}

export const accordion = defineComponent({
  name: "accordion",
  props: accordionProps,
  setup({ props, signal }) {
    // Allocated on first use, so a host-supplied id consumes no counter value.
    let autoId: string | undefined;
    const idPrefix = (): string => props.peek().id || (autoId ??= nextId());
    // The uncontrolled copy of the open set. It is written only while `value`
    // is absent, so a controlled accordion never renders a value the host did
    // not hand over.
    const uncontrolled = signal<readonly string[]>(
      normalizeOpen(props.peek().defaultValue, props.peek().type),
    );
    // The item the user last moved to. Rendering derives the tab stop from it;
    // the element map lets the key handler move DOM focus before that render.
    const focus = signal<string | undefined>(undefined);
    const triggerElements = new Map<string, HTMLElement>();

    const openSet = (): readonly string[] => {
      const current = props.peek();
      return normalizeOpen(current.value ?? uncontrolled.peek(), current.type);
    };

    const toggleItem = (item: AccordionItem): void => {
      const current = props.peek();
      if (!isEnabled(current, item)) {
        return;
      }
      const open = normalizeOpen(
        current.value ?? uncontrolled.peek(),
        current.type,
      );
      let next: string[];
      if (open.includes(item.value)) {
        // collapsible=false keeps the last open item open: a disclosure that can
        // always be closed would let a keyboard user collapse the only panel
        // and lose the state they came for.
        if (current.type === "single" && !current.collapsible) {
          return;
        }
        next = open.filter((value) => value !== item.value);
      } else if (current.type === "single") {
        next = [item.value];
      } else {
        next = [...open, item.value];
      }
      focus.set(item.value);
      if (current.value === undefined) {
        uncontrolled.set(next);
      }
      current.onValueChange?.(next);
    };

    const moveTo = (value: string): void => {
      focus.set(value);
      triggerElements.get(value)?.focus();
    };

    const onTriggerKeyDown = (event: KeyboardEvent, item: AccordionItem): void => {
      const current = props.peek();
      if (!isEnabled(current, item)) {
        return;
      }
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        // A native button turns Enter and Space into a click; preventing the
        // default is what stops the same press toggling twice.
        event.preventDefault();
        toggleItem(item);
        return;
      }
      const enabled = current.items.filter((entry) => entry.disabled !== true);
      const index = enabled.findIndex((entry) => entry.value === item.value);
      if (index === -1) {
        return;
      }
      let target: AccordionItem | undefined;
      if (event.key === "ArrowDown") {
        target = enabled[index + 1];
      } else if (event.key === "ArrowUp") {
        target = enabled[index - 1];
      } else if (event.key === "Home") {
        target = enabled[0];
      } else if (event.key === "End") {
        target = enabled[enabled.length - 1];
      } else {
        return;
      }
      // Movement clamps at the ends instead of wrapping, like the calendar's
      // grid edges: a tab stop that teleports across the list is harder to
      // follow than one that stops, and Home/End already cover the jump.
      if (target === undefined) {
        return;
      }
      event.preventDefault();
      moveTo(target.value);
    };

    return {
      api: {
        /** The open set as the component currently renders it. */
        openValues(): string[] {
          return [...openSet()];
        },
        /** Opens or closes one item, exactly as a click on its trigger would. */
        toggle(value: string): void {
          const item = props.peek().items.find((entry) => entry.value === value);
          if (item !== undefined) {
            toggleItem(item);
          }
        },
      },
      view() {
        const current = props();
        const open = normalizeOpen(current.value ?? uncontrolled(), current.type);
        const stop = tabStopOf(current, open, focus());
        const prefix = idPrefix();

        const itemView = (item: AccordionItem): Description => {
          const isOpen = open.includes(item.value);
          const disabled = !isEnabled(current, item);
          const state = isOpen ? "open" : "closed";
          const triggerId = `${prefix}-trigger-${item.value}`;
          const panelId = `${prefix}-panel-${item.value}`;
          return {
            tag: "div",
            key: item.value,
            attrs: {
              "data-value": item.value,
              "data-state": state,
              "data-disabled": disabled ? "" : undefined,
            },
            children: [
              {
                // APG recommends a heading around each trigger so the sections
                // appear in landmark navigation. The heading is only a wrapper:
                // the button owns the state and still names the panel, so
                // aria-labelledby never points at the heading.
                tag: headingTag(current.headingLevel),
                children: [
                  {
                    tag: "button",
                    attrs: {
                      type: "button",
                      id: triggerId,
                      "aria-expanded": isOpen ? "true" : "false",
                      // Always written, even while the panel is unmounted: the
                      // attribute says which region this trigger owns, and making it
                      // appear a render after the press would be heard as a change.
                      "aria-controls": panelId,
                      "aria-disabled": disabled ? "true" : undefined,
                      "data-state": state,
                      "data-disabled": disabled ? "" : undefined,
                      "data-value": item.value,
                      tabindex: stop === item.value ? 0 : -1,
                    },
                    on: {
                      click: () => toggleItem(item),
                      keydown: (event) => {
                        if (event instanceof KeyboardEvent) {
                          onTriggerKeyDown(event, item);
                        }
                      },
                    },
                    ref: (element) => {
                      // The ref is re-created every render, so the null call always
                      // pairs with the set that follows in the same patch.
                      if (element instanceof HTMLElement) {
                        triggerElements.set(item.value, element);
                      } else {
                        triggerElements.delete(item.value);
                      }
                    },
                    children: [item.label],
                  },
                ],
              },
              isOpen || current.keepMounted
                ? {
                    tag: "div",
                    attrs: {
                      id: panelId,
                      role: "region",
                      "aria-labelledby": triggerId,
                      "data-state": state,
                      "data-value": item.value,
                      hidden: isOpen ? undefined : true,
                    },
                    children: [...(item.content ?? [])],
                  }
                : undefined,
            ],
          };
        };

        return {
          tag: "div",
          attrs: {
            // An accordion is a vertical stack: the arrows are Up/Down and the
            // attribute is what a stylesheet switches its gaps on. There is no
            // orientation prop because a horizontal accordion is a carousel.
            "data-orientation": "vertical",
            "data-type": current.type,
            "data-disabled": current.disabled ? "" : undefined,
          },
          children: current.items.map(itemView),
        };
      },
    };
  },
});

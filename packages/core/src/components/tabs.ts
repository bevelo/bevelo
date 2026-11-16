// Tabs: one tablist, one panel per tab, and one roving tab stop.
//
// The selected value is a *value*, not an interaction mode: `value` (controlled)
// or `defaultValue` (uncontrolled) decides which tab is selected, and every
// gesture reports the next value through `onChange`. The selection is
// therefore derived from props on every render — a machine holding it would be a
// second copy of the host's state, and the host would have to keep the two in
// step. What the component does own is focus, because automatic activation makes
// focus and selection two different things that must agree.
//
// The WAI-ARIA tabs pattern is implemented as written: arrows move (and, in
// automatic mode, select), Home/End go to the ends, disabled tabs are skipped and
// cannot be selected, manual mode selects on Enter/Space, and a horizontal
// tablist follows the reading direction. Panels are unmounted unless the host
// asks to mount them all, in which case the inactive ones are marked `hidden`.

import { defineComponent, prop } from "../component";
import { instanceIdFor, lazyInstanceId } from "../id";
import type { ResolvedProps } from "../component";
import type { Child, Description } from "../render";

/** One tab and the panel it controls. */
export interface TabItem {
  /** Identity of the tab; it is the selected value. */
  readonly value: string;
  /** The tab's text. */
  readonly label: string;
  /** A disabled tab cannot be selected or reached with the arrows. */
  readonly disabled?: boolean;
  /** The panel's content. */
  readonly content?: readonly Child[];
}

/** How a focused tab becomes the selected one. */
export type TabsActivationMode = "automatic" | "manual";

/** Which way the selected tab moved, the reference's activation direction. */
export type TabsDirection = "none" | "left" | "right" | "up" | "down";

const tabsProps = {
  /** The host's selected value. A present value makes the tabs controlled. */
  value: prop.data<string>(),
  /** What is selected when the host does not control it. */
  defaultValue: prop.text(""),
  /** Axis of the tablist, which decides which arrow keys move. */
  orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
  /** Whether moving focus also selects, or selection waits for Enter/Space. */
  activationMode: prop.choice(["automatic", "manual"], "automatic"),
  /**
   * Whether every panel stays mounted, with the inactive ones hidden.
   *
   * On by default because that is what the tabs pattern needs: a tab's
   * `aria-controls` has to name an element that exists, and a panel that is only
   * created on selection leaves every other tab pointing at nothing. Turn it off
   * for a tablist whose panels are expensive; `aria-controls` is then written
   * only for the panel that is mounted.
   */
  mountAllPanels: prop.boolean(true),
  /** Disables the whole tablist. */
  disabled: prop.boolean(false),
  /** Reports the next value; the host owns what follows. */
  onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
  /** The tabs, in render order. */
  items: prop.list<TabItem>([]),
  /** Id prefix for the tab and panel ids. Pass `id` for a stable id in
   * server-rendered output; it is generated from a counter when absent.
   * Rendering two tablists with the same id is a host error — ids must be unique
   * in a document. */
  id: prop.text(""),
  /** Accessible name of the tablist. */
  label: prop.text(""),
};

type TabsProps = ResolvedProps<typeof tabsProps>;

/**
 * The reading direction of the element a key arrived on. `:dir()` sees the
 * direction the layout actually uses, including one set in CSS; the fallback
 * covers engines without `:dir()`, where the nearest dir attribute is the best
 * available answer.
 */
function isRtl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  try {
    return target.matches(":dir(rtl)");
  } catch {
    return target.closest("[dir=rtl]") !== null;
  }
}

/**
 * The selected tab, or undefined when the host's controlled value names nothing
 * that can be selected.
 *
 * Uncontrolled tabs fall back to the first enabled tab when their own value names
 * nothing — an empty `defaultValue` should still land somewhere. Controlled tabs
 * do not: the host's value is the answer, and quietly selecting a different tab
 * would hide the mistake.
 */
function activeOf(props: TabsProps, uncontrolled: string): string | undefined {
  const wanted = props.value ?? uncontrolled;
  const match = props.items.find(
    (item) => item.value === wanted && item.disabled !== true,
  );
  if (match !== undefined) {
    return match.value;
  }
  if (props.value !== undefined) {
    return undefined;
  }
  return props.items.find((item) => item.disabled !== true)?.value;
}

/**
 * The tab that carries tabindex=0: the one the user last moved to while it is
 * still reachable, else the selected tab, else the first enabled tab. A tablist
 * whose selection is invalid still needs a way in.
 */
function tabStopOf(
  props: TabsProps,
  active: string | undefined,
  focused: string | undefined,
): string | undefined {
  if (props.disabled) {
    return undefined;
  }
  const enabled = props.items.filter((item) => item.disabled !== true);
  const byFocus = enabled.find((item) => item.value === focused);
  const byActive = enabled.find((item) => item.value === active);
  return (byFocus ?? byActive ?? enabled[0])?.value;
}

export const tabs = defineComponent({
  name: "tabs",
  props: tabsProps,
  setup({ props, signal }) {
    // Allocated on first use, so a host-supplied id consumes no counter value.
    const autoId = lazyInstanceId("tabs");
    const idPrefix = (): string => instanceIdFor(props.peek().id, autoId);
    // The uncontrolled selection. Written only while `value` is absent, so a
    // controlled tablist never renders a value the host did not hand over.
    const uncontrolled = signal<string>(props.peek().defaultValue);
    // The tab the user last moved to; the element map lets the key handler move
    // DOM focus before the flush that rewrites tabindex.
    const focus = signal<string | undefined>(undefined);
    const tabElements = new Map<string, HTMLElement>();
    // The reference's data-activation-direction: which way the newly selected
    // tab lies from the one it replaced, in the tablist's reading direction.
    // "none" before anything has been replaced and when the selection did not
    // move (a re-render, a controlled value the host restored).
    let previousActive: string | undefined;
    let direction: TabsDirection = "none";

    const activeValue = (): string | undefined => {
      const current = props.peek();
      return activeOf(current, uncontrolled.peek());
    };

    const select = (value: string): void => {
      const current = props.peek();
      if (current.disabled) {
        return;
      }
      const item = current.items.find((entry) => entry.value === value);
      if (item === undefined || item.disabled === true) {
        return;
      }
      // A click is also a move: the tab the user just pressed becomes the tab
      // stop, so tabbing away and back returns to it rather than to whichever
      // tab the arrows last visited.
      focus.set(item.value);
      if (activeOf(current, uncontrolled.peek()) === value) {
        return;
      }
      if (current.value === undefined) {
        uncontrolled.set(value);
      }
      current.onChange?.(value);
    };

    /** The way `to` lies from `from`, in the axis the tablist uses. */
    const activationDirection = (
      current: ResolvedProps<typeof tabsProps>,
      from: string,
      to: string,
    ): TabsDirection => {
      const fromIndex = current.items.findIndex((entry) => entry.value === from);
      const toIndex = current.items.findIndex((entry) => entry.value === to);
      if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
        return "none";
      }
      const forward = toIndex > fromIndex;
      if (current.orientation === "vertical") {
        return forward ? "down" : "up";
      }
      // The tabs render in order; in RTL the same order runs the other way on
      // screen, so "right" is the direction the reading order grows in.
      const anchor = tabElements.get(from);
      const rtl = anchor !== undefined && isRtl(anchor);
      return (rtl ? !forward : forward) ? "right" : "left";
    };

    const moveTo = (value: string): void => {
      focus.set(value);
      tabElements.get(value)?.focus();
    };

    const onTabKeyDown = (event: KeyboardEvent, item: TabItem): void => {
      const current = props.peek();
      if (current.disabled || item.disabled === true) {
        return;
      }
      if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
        // In manual mode this is the activation; in automatic mode the tab is
        // already selected, so the press is a no-op rather than a second path.
        event.preventDefault();
        select(item.value);
        return;
      }
      const enabled = current.items.filter((entry) => entry.disabled !== true);
      const index = enabled.findIndex((entry) => entry.value === item.value);
      if (index === -1) {
        return;
      }
      const horizontal = current.orientation === "horizontal";
      const rtl = horizontal && isRtl(event.currentTarget);
      const nextKey = horizontal ? (rtl ? "ArrowLeft" : "ArrowRight") : "ArrowDown";
      const previousKey = horizontal ? (rtl ? "ArrowRight" : "ArrowLeft") : "ArrowUp";
      let target: TabItem | undefined;
      if (event.key === nextKey) {
        // The tabs pattern wraps: from the last tab the next arrow goes back to
        // the first, unlike the accordion where movement stops at the ends.
        target = enabled[(index + 1) % enabled.length];
      } else if (event.key === previousKey) {
        target = enabled[(index - 1 + enabled.length) % enabled.length];
      } else if (event.key === "Home") {
        target = enabled[0];
      } else if (event.key === "End") {
        target = enabled[enabled.length - 1];
      } else {
        return;
      }
      if (target === undefined) {
        return;
      }
      event.preventDefault();
      moveTo(target.value);
      if (current.activationMode === "automatic") {
        select(target.value);
      }
    };

    return {
      api: {
        /** The selected tab as the component currently renders it. */
        selectedValue(): string | undefined {
          return activeValue();
        },
        /** Selects a tab, exactly as a click on it would. */
        select,
      },
      view() {
        const current = props();
        const active = activeOf(current, uncontrolled());
        const stop = tabStopOf(current, active, focus());
        const prefix = idPrefix();
        // The direction belongs to the change, not to a render: recompute only
        // when the selected value actually moved.
        if (active !== previousActive) {
          direction =
            previousActive === undefined || active === undefined
              ? "none"
              : activationDirection(current, previousActive, active);
          previousActive = active;
        }

        // The tab is the part a host may want to own: one element per tab, the
        // one carrying role=tab, marked without touching the tag or the role.
        // The tablist and the panels are marked too. They used to be left
        // unmarked because base.css styled [data-part="list"] and
        // [data-part="panel"] for the command palette; those rules are scoped to
        // the palette's own panel now, so the names are safe for any component.
        const tabView = (item: TabItem): Description => {
          const selected = item.value === active;
          const disabled = current.disabled || item.disabled === true;
          return {
            tag: "button",
            key: item.value,
            attrs: {
              type: "button",
              role: "tab",
              id: prefix + "-tab-" + item.value,
              // Written only when the panel is in the DOM: a reference that does
              // not resolve is a broken relationship, not a promise of one. With
              // the default `mountAllPanels` every panel is mounted and this is
              // always present.
              "aria-controls":
                current.mountAllPanels || selected ? prefix + "-panel-" + item.value : undefined,
              // aria-selected is written for every tab, not only the selected
              // one: a screen reader reads "not selected" from the absence of
              // the attribute too, but an explicit false is what the pattern
              // asks for.
              "aria-selected": selected ? "true" : "false",
              "aria-disabled": disabled ? "true" : undefined,
              "data-state": selected ? "active" : "inactive",
              "data-disabled": disabled ? "" : undefined,
              "data-activation-direction": direction,
              "data-value": item.value,
              "data-part": "tab",
              "data-slot": "tabs-tab",
              tabindex: stop === item.value ? 0 : -1,
            },
            on: {
              click: () => select(item.value),
              keydown: (event) => {
                if (event instanceof KeyboardEvent) {
                  onTabKeyDown(event, item);
                }
              },
            },
            ref: (element) => {
              if (element instanceof HTMLElement) {
                tabElements.set(item.value, element);
              } else {
                tabElements.delete(item.value);
              }
            },
            children: [item.label],
          };
        };

        const panelView = (item: TabItem): Description => {
          const selected = item.value === active;
          return {
            tag: "div",
            key: "panel:" + item.value,
            attrs: {
              role: "tabpanel",
              "data-part": "panel",
              "data-slot": "tabs-panel",
              id: prefix + "-panel-" + item.value,
              "aria-labelledby": prefix + "-tab-" + item.value,
              // The panel is a focus destination of its own, per the pattern:
              // content without a focusable child would otherwise be unreachable.
              tabindex: 0,
              "data-state": selected ? "active" : "inactive",
              "data-activation-direction": direction,
              "data-value": item.value,
              hidden: selected ? undefined : true,
            },
            children: [...(item.content ?? [])],
          };
        };

        return {
          tag: "div",
          attrs: {
            "data-slot": "tabs",
            "data-orientation": current.orientation,
            "data-activation-direction": direction,
            "data-disabled": current.disabled ? "" : undefined,
          },
          children: [
            {
              tag: "div",
              attrs: {
                role: "tablist",
                "data-part": "list",
                "data-slot": "tabs-list",
                "aria-orientation": current.orientation,
                "aria-label": current.label || undefined,
                "data-orientation": current.orientation,
                "data-activation-direction": direction,
              },
              children: current.items.map(tabView),
            },
            ...current.items
              .filter(
                (item) => current.mountAllPanels || item.value === active,
              )
              .map(panelView),
          ],
        };
      },
    };
  },
});

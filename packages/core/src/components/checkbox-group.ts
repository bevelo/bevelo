// A checkbox group: a labelled set of independent choices with one tab stop.
//
// It is not a radio group wearing a different hat. A radio group holds exactly
// one value and "none" is not a state; a checkbox group holds a *set*, every box
// toggles on its own, and "none chosen" is the normal starting point. So the
// value is a list of item ids, normalised against the items on every read: the
// reported array is always in item order, never in click order, and always a
// fresh array, so a host that compares by identity sees a new value only when
// the set actually changed.
//
// Markup shape: one `span[role="checkbox"]` per item, not a native
// `input[type="checkbox"]`. Reasons:
//
//   - The tab stop is a property of the group, not of each box. The APG model
//     this component implements is a composite widget: arrows move between
//     boxes and exactly one box is in the tab order at any time. A group of
//     native inputs is a *set of independently tabbable controls*, so putting a
//     roving tabindex on them would take them out of the browser's own
//     sequential order and hand Space/click activation to a mix of native and
//     scripted paths.
//   - The kit already has this shape: the table's selection cell is a
//     `span[role="checkbox"]` with aria-checked and data-state, and the radio
//     group's items are the same "element is the control" model with a roving
//     tabindex. Reusing the shape keeps one DOM contract (and one stylesheet
//     story) for "a checkbox-shaped control".
//   - The visual mark stays the shared `span[data-indicator]` hook, so a
//     checkbox-group item and a standalone checkbox can share the draw rules.
//   - The keyboard path is then identical in a browser and in jsdom: Space is
//     handled here, so a test can prove it by dispatching a keydown.
//
// The cost is no native form participation (no name/value submission). The
// component reports ids through onChange; a host that needs a form field
// mirrors the set into a hidden input (or uses one checkbox component per row).
//
// Roving focus is the shared engine in engines/roving, not a second keydown
// handler: this component describes the boxes, the engine owns the tab stop,
// the arrow keys and Home/End. The view never renders `tabindex`; the engine
// writes it, and a second writer would undo the tab stop on the next render.
//
// Disabled: an item's `disabled` (or the group's) removes it from the arrows and
// from the tab order, and a press is refused. A fully disabled group has no tab
// stop at all, which is the honest answer rather than one that goes nowhere.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus, RovingOrientation } from "../engines/roving";

/** One box in the group. */
export interface CheckboxGroupItem {
  /** Identity of the box; it is the id the reported list carries. */
  readonly id: string;
  /** Visible text, and the box's accessible name. */
  readonly label: string;
  /** Secondary text under the label. Presentational: the name stays `label`. */
  readonly description?: string;
  /** A disabled box cannot be toggled or reached with the arrows. */
  readonly disabled?: boolean;
}

/** Which arrow pair moves between boxes. */
export type CheckboxGroupOrientation = "horizontal" | "vertical";

/**
 * The ids in item order, deduplicated, with ids no item carries dropped.
 *
 * This is the one normalisation the component needs: it makes "item order" a
 * fact of the reported array rather than a convention a host could break by
 * echoing back a click-ordered list.
 */
function orderIds(items: readonly CheckboxGroupItem[], ids: readonly string[]): string[] {
  const wanted = new Set(ids);
  return items.filter((item) => wanted.has(item.id)).map((item) => item.id);
}

export const checkboxGroup = defineComponent({
  name: "checkbox-group",
  props: {
    /** The host's chosen ids. A present value makes the group controlled. */
    value: prop.data<readonly string[]>(),
    /** What is chosen when the host does not control it. */
    defaultValue: prop.list<string>([]),
    /** Accessible name of the group. Required: a group with no name is not
     * announced as a group at all. */
    label: prop.text(""),
    /** The boxes, in render order. The reported list follows this order. */
    items: prop.list<CheckboxGroupItem>([]),
    /** Axis of the group, which decides which arrow keys move. */
    orientation: prop.choice(["horizontal", "vertical"], "vertical"),
    /** Disables every box at once. */
    disabled: prop.boolean(false),
    /** Reports the next chosen list; the host owns what follows. */
    onChange: prop.fn<(ids: string[]) => void>().aliasedAs("onValueChange"),
  },
  setup({ props, signal }) {
    let root: HTMLElement | undefined;
    let engine: RovingFocus | undefined;
    let engineOrientation: RovingOrientation | undefined;

    // The uncontrolled copy of the chosen set. Written only while `value` is
    // absent, so a controlled group never renders a value the host did not send.
    const uncontrolled = signal<readonly string[]>(props.peek().defaultValue);

    /** The chosen ids as the component currently renders them: item order,
     * deduplicated, unknown ids dropped. Always a new array. */
    const chosenIds = (): string[] => {
      const p = props.peek();
      return orderIds(p.items, p.value ?? uncontrolled.peek());
    };

    const itemFor = (id: string): CheckboxGroupItem | undefined =>
      props.peek().items.find((item) => item.id === id);

    /** Toggle one box, report the new set, and leave a controlled host the
     * chance to veto it (the render reads `value`, so a rejected toggle simply
     * never appears). */
    const toggleItem = (item: CheckboxGroupItem): void => {
      const p = props.peek();
      if (p.disabled || item.disabled === true) {
        return;
      }
      const next = new Set(chosenIds());
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      const ids = orderIds(p.items, [...next]);
      if (p.value === undefined) {
        uncontrolled.set(ids);
      }
      p.onChange?.(ids);
    };

    const stopEngine = (): void => {
      engine?.destroy();
      engine = undefined;
      engineOrientation = undefined;
    };

    // Called from the root ref after every patch (the ref is a fresh function
    // per view, so the renderer re-invokes it), which is the only moment the
    // engine can see the item set the user sees.
    const syncEngine = (): void => {
      if (!root) {
        return;
      }
      const p = props.peek();
      if (engine && engineOrientation !== p.orientation) {
        stopEngine();
      }
      if (!engine) {
        engine = createRovingFocus(root, {
          // The row div carries no role; the control inside it does. Naming the
          // control explicitly keeps the row (label + description) from being a
          // focus target of its own.
          itemSelector: '[role="checkbox"]',
          orientation: p.orientation,
          // Movement clamps at the ends: nothing is "selected" in the radio
          // sense, so wrapping between the last and first box would be a jump
          // with no model behind it.
          loop: false,
        });
        engineOrientation = p.orientation;
        return;
      }
      engine.refresh();
    };

    return {
      api: {
        /** The chosen ids, in item order, as the component renders them. */
        values(): string[] {
          return chosenIds();
        },
        /** Toggles one box, exactly as a click on it would. */
        toggle(id: string): void {
          const item = itemFor(id);
          if (item !== undefined) {
            toggleItem(item);
          }
        },
      },
      mount(element) {
        root = element;
        syncEngine();
        return () => {
          stopEngine();
          root = undefined;
        };
      },
      view() {
        const p = props();
        const chosen = new Set(orderIds(p.items, p.value ?? uncontrolled()));

        const itemView = (item: CheckboxGroupItem): Description => {
          const checked = chosen.has(item.id);
          const disabled = p.disabled || item.disabled === true;
          const state = checked ? "checked" : "unchecked";

          // The drawn mark. Same hook and same aria-hidden rule as a standalone
          // checkbox, so one stylesheet rule can serve both.
          const indicator: Description = {
            tag: "span",
            attrs: {
              "aria-hidden": "true",
              "data-indicator": "",
              "data-state": state,
              "data-slot": "checkbox-indicator",
              "data-part": "indicator",
            },
          };

          // The control is the element the roving engine focuses and the only
          // node carrying role=checkbox. Its name comes from aria-label rather
          // than from its content, because the label is a sibling (a box that
          // contained its own label would be stretched by the drawn box rule).
          const control: Description = {
            tag: "span",
            attrs: {
              role: "checkbox",
              "data-slot": "checkbox",
              "data-part": "checkbox",
              "aria-checked": checked ? "true" : "false",
              "aria-label": item.label,
              "aria-disabled": disabled ? "true" : undefined,
              "data-value": item.id,
              "data-state": state,
              "data-disabled": disabled ? "" : undefined,
            },
            children: [indicator],
          };

          const label: Description = {
            tag: "span",
            attrs: { "data-label": "" },
            children: [item.label],
          };

          // The description slot is always in the child list (empty when the
          // item has none) so the row patches positionally: a description
          // appearing or leaving never re-creates the control and never loses
          // focus.
          const description: Description | null =
            item.description === undefined || item.description === ""
              ? null
              : {
                  tag: "span",
                  attrs: { "data-description": "" },
                  children: [item.description],
                };

          return {
            tag: "div",
            key: item.id,
            attrs: {
              "data-state": state,
              "data-disabled": disabled ? "" : undefined,
            },
            // The whole row is a target: the label text is what a user aims at,
            // and the control's own click bubbles through here, so one handler
            // toggles exactly once.
            on: { click: () => toggleItem(item) },
            children: [control, label, description],
          };
        };

        return {
          tag: "div",
          attrs: {
            role: "group",
            "data-slot": "checkbox-group",
            "data-part": "group",
            // A group's name is the only thing that tells a screen-reader user
            // these boxes belong together, so it is written whenever given.
            "aria-label": p.label || undefined,
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-orientation": p.orientation,
            "data-count": String(p.items.length),
            "data-disabled": p.disabled ? "" : undefined,
          },
          ref: (element) => {
            if (element instanceof HTMLElement) {
              syncEngine();
            }
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              // Arrows and Home/End belong to the roving engine (its listener is
              // on the same root); Space is this component's, because a
              // span[role=checkbox] has no native activation of its own.
              if (event.key !== " " && event.key !== "Spacebar") {
                return;
              }
              const target = event.target;
              if (!(target instanceof Element)) {
                return;
              }
              const control = target.closest('[role="checkbox"]');
              const id = control?.getAttribute("data-value");
              if (id === undefined || id === null) {
                return;
              }
              const item = itemFor(id);
              if (!item || item.disabled === true) {
                return;
              }
              // preventDefault keeps the page from scrolling on the press; the
              // toggle below is the only activation path.
              event.preventDefault();
              toggleItem(item);
            },
          },
          children: p.items.map(itemView),
        };
      },
    };
  },
});

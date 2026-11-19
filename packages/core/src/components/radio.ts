// A radio group: one selection out of a list, with a roving tabindex.
//
// The group owns two things, both of them focus/selection bookkeeping: which
// value is chosen (when the host does not control it) and which radio currently
// carries the tabindex. Everything else is read from props.
//
// Movement follows the APG radio pattern: arrows move *and* select, Home/End
// move focus only, and Space selects the focused radio. Horizontal arrows follow
// the element's reading direction (`:dir(rtl)`), so "next" means right in LTR and
// left in RTL; vertical groups never flip.
//
// Markup: every item is a `label[data-slot="label"]` row holding the dot
// (`[role=radio][data-slot="radio"]`, with the mark inside) and the visible
// text beside it. That is the reference's DOM: its stylesheet sizes
// `[data-slot="radio"]` to the 16px circle, so the words cannot live in that
// element. The row keeps the click handler (a label's activation only reaches a
// labelable descendant, and a span is not one) and mirrors the state for CSS.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import { formValueCarrier } from "../foundation/forms";
import type { Child, Description } from "../render";

/** One radio in the group. */
export interface RadioItem {
  readonly value: string;
  /** Visible text, and the radio's accessible name. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Content rendered before the label, with a `data-icon` wrapper that is
   * aria-hidden: the label stays the accessible name. */
  readonly icon?: readonly Child[];
  /** Secondary text rendered after the label, in a `span[data-description]`.
   * Presentational: the accessible name stays `label`, so a description never
   * changes what the radio is called. */
  readonly description?: string;
}

export type RadioOrientation = "horizontal" | "vertical";

/** The values that can still be chosen, in render order. */
function usableItems(items: readonly RadioItem[]): RadioItem[] {
  return items.filter((item) => item.disabled !== true);
}

/**
 * Which radio carries the tabindex.
 *
 * Priority: the radio the user moved to (if it is still there), then the
 * host's selection, then the first enabled radio. The first fallback is what
 * keeps one tab stop when nothing is selected; the other two keep Home/End from
 * leaving the tab stop on an item that was just removed or disabled.
 */
function resolveRoving(
  items: readonly RadioItem[],
  focus: string | undefined,
  selected: string,
): string | undefined {
  const usable = usableItems(items);
  if (usable.length === 0) {
    return undefined;
  }
  if (focus !== undefined && usable.some((item) => item.value === focus)) {
    return focus;
  }
  if (usable.some((item) => item.value === selected)) {
    return selected;
  }
  return usable[0]?.value;
}

export const radio = defineComponent({
  name: "radio",
  props: {
    /** Controlled selection. Left out, the group keeps its own. */
    value: prop.data<string>(),
    defaultValue: prop.text(""),
    disabled: prop.boolean(false),
    /** Refuses every selection change while leaving focus movement intact. */
    readOnly: prop.boolean(false),
    /** Marks the group invalid for stylesheets and assistive technology. */
    invalid: prop.boolean(false),
    orientation: prop.choice(["horizontal", "vertical"], "vertical"),
    /** Whether the arrows wrap at the ends or stop there. */
    loop: prop.boolean(true),
    /** Accessible name of the group. */
    label: prop.text(""),
    /** Custom content for the drawn mark, replacing the shape the stylesheet
     * draws for every radio (the group's mark, not a per-item value). It renders
     * inside a `span[data-indicator][aria-hidden=true]` wrapper, so an icon or an
     * SVG can be the mark without becoming part of any radio's name. */
    indicator: prop.list<Child>([]),
    /** The radios, in order. */
    items: prop.list<RadioItem>([]),
    /** Form field name; when present each radio renders a hidden input that
     * submits the group's value the way a native radio group does. */
    name: prop.text(""),
    onChange: prop.fn<(value: string) => void>().aliasedAs("onValueChange"),
  },
  setup({ props, signal }) {
    let root: HTMLElement | undefined;
    const elements = new Map<string, HTMLElement>();

    const internal = signal(props.peek().value ?? props.peek().defaultValue);
    const focusValue = signal<string | undefined>(undefined);

    /** The selection in effect: the host's when controlled, ours otherwise. */
    const readSelected = (): string => props.peek().value ?? internal.peek();

    /** Where the tabindex is, read without subscribing. */
    const readRoving = (): string | undefined => {
      const p = props.peek();
      return resolveRoving(p.items, focusValue.peek(), readSelected());
    };

    const focusElement = (value: string | undefined): void => {
      if (value !== undefined) {
        elements.get(value)?.focus();
      }
    };

    /** Choose a value, report it, and put focus on it. */
    const select = (value: string): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const item = p.items.find((entry) => entry.value === value);
      if (!item || item.disabled === true) {
        return;
      }
      if (p.readOnly) {
        // Readonly refuses the value but not the roving tab stop: arrows still
        // move focus (and the announcement), they just change nothing.
        focusValue.set(value);
        focusElement(value);
        return;
      }
      if (readSelected() !== value) {
        if (p.value === undefined) {
          internal.set(value);
        }
        p.onChange?.(value);
      }
      focusValue.set(value);
      focusElement(value);
    };

    /** Arrow movement: move focus *and* select, skipping disabled radios. */
    const step = (direction: 1 | -1): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const usable = usableItems(p.items);
      if (usable.length === 0) {
        return;
      }
      const current = readRoving();
      const index = usable.findIndex((item) => item.value === current);
      let nextIndex: number;
      if (index === -1) {
        nextIndex = direction === 1 ? 0 : usable.length - 1;
      } else {
        nextIndex = index + direction;
        if (nextIndex < 0) {
          nextIndex = p.loop ? usable.length - 1 : 0;
        } else if (nextIndex >= usable.length) {
          nextIndex = p.loop ? 0 : usable.length - 1;
        }
      }
      const target = usable[nextIndex];
      if (target) {
        select(target.value);
      }
    };

    /** Home/End: move focus only, as the APG radio pattern says. */
    const jump = (to: "first" | "last"): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const usable = usableItems(p.items);
      const target = to === "first" ? usable[0] : usable[usable.length - 1];
      if (!target) {
        return;
      }
      focusValue.set(target.value);
      focusElement(target.value);
    };

    return {
      api: {
        /** The chosen value, or "" when nothing is chosen. */
        value(): string {
          return readSelected();
        },
        /** The value whose radio currently has the tabindex. */
        focused(): string | undefined {
          return readRoving();
        },
        select,
      },
      mount(element) {
        root = element;
        return () => {
          root = undefined;
          elements.clear();
        };
      },
      view() {
        const p = props();
        const selected = p.value ?? internal();
        const roving = resolveRoving(p.items, focusValue(), selected);
        const groupDisabled = p.disabled;
        const horizontal = p.orientation === "horizontal";

        const itemDescription = (item: RadioItem): Description => {
          const checked = item.value === selected;
          const disabled = groupDisabled || item.disabled === true;
          const state = checked ? "checked" : "unchecked";
          // The mark the stylesheet draws. A custom indicator replaces it for
          // every radio in the group: the mark is the group's chrome, not a value
          // per item, so one prop describes all of them.
          const mark: Description | null =
            p.indicator.length > 0
              ? {
                  tag: "span",
                  attrs: {
                    "aria-hidden": "true",
                    "data-indicator": "",
                    "data-slot": "radio-indicator",
                    "data-part": "indicator",
                    "data-state": state,
                  },
                  children: [...p.indicator],
                }
              : null;
          // The icon slot is a wrapper, and aria-hidden: the label stays the
          // name even when the icon is a glyph or an image.
          const icon: Description | null =
            item.icon !== undefined && item.icon.length > 0
              ? {
                  tag: "span",
                  attrs: { "data-icon": "", "aria-hidden": "true" },
                  children: [...item.icon],
                }
              : null;
          const description: Description | null =
            item.description === undefined || item.description === ""
              ? null
              : {
                  tag: "span",
                  attrs: { "data-description": "" },
                  children: [item.description],
                };
          // The control is the dot alone: `[data-slot="radio"]` is what the
          // reference stylesheet sizes to the 16px circle, so the label text
          // cannot live inside it. It keeps the role, the name, the tab stop and
          // the state; everything visible around it is the row's.
          const control: Description = {
            tag: "span",
            attrs: {
              role: "radio",
              "data-slot": "radio",
              "data-part": "radio",
              "aria-checked": checked ? "true" : "false",
              // The name comes from the label prop, so the icon and description
              // slots beside it never change what the radio is called.
              "aria-label": item.label,
              "aria-disabled": disabled ? "true" : undefined,
              "data-state": state,
              "data-value": item.value,
              // Disabled by the item or by the group: the stylesheet only needs
              // to know that this radio cannot be chosen.
              "data-disabled": disabled ? "" : undefined,
              "data-readonly": p.readOnly ? "" : undefined,
              "data-invalid": p.invalid ? "" : undefined,
              "data-checked": checked ? "" : undefined,
              "data-unchecked": checked ? undefined : "",
              "aria-readonly": p.readOnly ? "true" : undefined,
              "aria-invalid": p.invalid ? "true" : undefined,
              tabindex: disabled ? -1 : item.value === roving ? 0 : -1,
            },
            ref: (element) => {
              if (element instanceof HTMLElement) {
                elements.set(item.value, element);
              } else {
                elements.delete(item.value);
              }
            },
            children: [mark],
          };
          // The row is the host's label slot: a `<label>` next to the dot is
          // what the reference composes, and it is also what makes the text a
          // click target (a label's activation reaches a labelable descendant,
          // and the dot is not one, so the row keeps the click handler).
          return {
            tag: "label",
            key: item.value,
            attrs: {
              "data-slot": "label",
              "data-part": "label",
              "data-state": state,
              "data-disabled": disabled ? "" : undefined,
            },
            on: { click: () => select(item.value) },
            // Every slot is always in the child list (empty when unused) so the
            // item patches positionally: an icon or description appearing never
            // re-creates the radio and never loses focus.
            children: [
              control,
              icon,
              { tag: "span", attrs: { "data-label": "" }, children: [item.label] },
              description,
            ],
          };
        };

        return {
          tag: "div",
          attrs: {
            role: "radiogroup",
            "data-slot": "radio-group",
            "data-part": "group",
            "aria-label": p.label || undefined,
            "aria-disabled": groupDisabled ? "true" : undefined,
            "data-orientation": p.orientation,
            "data-disabled": groupDisabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "aria-readonly": p.readOnly ? "true" : undefined,
            "aria-invalid": p.invalid ? "true" : undefined,
          },
          on: {
            keydown: (event) => {
              if (!(event instanceof KeyboardEvent) || props.peek().disabled) {
                return;
              }
              // Read from the live element, not from the render that installed
              // this handler: a host may flip `dir` without re-rendering.
              const rtl = root?.matches(":dir(rtl)") ?? false;
              let handled = true;
              switch (event.key) {
                case "ArrowRight":
                  if (horizontal) {
                    step(rtl ? -1 : 1);
                  } else {
                    handled = false;
                  }
                  break;
                case "ArrowLeft":
                  if (horizontal) {
                    step(rtl ? 1 : -1);
                  } else {
                    handled = false;
                  }
                  break;
                case "ArrowDown":
                  if (horizontal) {
                    handled = false;
                  } else {
                    step(1);
                  }
                  break;
                case "ArrowUp":
                  if (horizontal) {
                    handled = false;
                  } else {
                    step(-1);
                  }
                  break;
                case "Home":
                  jump("first");
                  break;
                case "End":
                  jump("last");
                  break;
                case " ":
                case "Spacebar": {
                  const value = readRoving();
                  if (value !== undefined) {
                    select(value);
                  }
                  break;
                }
                default:
                  handled = false;
              }
              if (handled) {
                event.preventDefault();
              }
            },
          },
          children: [
            ...p.items.map(itemDescription),
            ...p.items.flatMap((item) => {
              const carrier = formValueCarrier({
                name: p.name,
                type: "radio",
                value: item.value,
                checked: item.value === selected,
                disabled: groupDisabled || item.disabled === true,
                slot: "radio-input",
              });
              return carrier === null ? [] : [{ tag: "input", attrs: { ...carrier, "data-part": "input" } }];
            }),
          ],
        };
      },
    };
  },
});

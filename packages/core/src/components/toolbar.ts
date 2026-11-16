// A toolbar: one labelled row of actions with a single tab stop.
//
// A toolbar is a roving group, not a list of tabs: nothing is selected, so the
// component owns no state at all. The keyboard contract (one tab stop, arrows
// move, Home/End jump) lives in the shared roving engine, and the component's
// job is to describe the buttons and turn Enter/Space/click into onClick. A
// toolbar that re-implemented its own keydown handler would be the first copy of
// the engine, and menubar and pagination would be the second and third.
//
// The reference's toolbar is more than buttons: a divider between groups, a
// group that can be disabled as one, a text field and a link. They are entries
// of the same list here rather than six components, because they all share the
// one thing that makes a toolbar a toolbar — the single tab stop and the arrows
// that move it. Each entry is a discriminated union member so an entry that is
// an input cannot also be a link, and the renderer switches on `kind`.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Child } from "../render";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus, RovingOrientation } from "../engines/roving";

/** One action in the toolbar. */
export interface ToolbarButtonItem {
  /** Defaults to "button"; the other members carry their own literal kind. */
  readonly kind?: "button";
  /** Reported through onClick; also the stable key. */
  readonly value: string;
  /** Visible text and, when no icon is given, the accessible name. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Content rendered before the label; composition by description. */
  readonly icon?: readonly Child[];
}

/** A link in the toolbar: it navigates, and the arrows still move onto it. */
export interface ToolbarLinkItem {
  readonly kind: "link";
  readonly value: string;
  readonly label: string;
  readonly href: string;
  readonly disabled?: boolean;
  readonly icon?: readonly Child[];
}

/**
 * A text field in the toolbar.
 *
 * It is focusable with the arrows like every other entry, but its arrow keys
 * move the caret, not the tab stop: the keydown handler below leaves the input
 * alone, so a user typing a query never gets yanked to the next button.
 */
export interface ToolbarInputItem {
  readonly kind: "input";
  /** Stable key and data-value; never the text. */
  readonly value: string;
  /** Accessible name of the field. */
  readonly label: string;
  readonly text?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  /** Reports typing; a controlled host writes `text` back. */
  readonly onInput?: (value: string) => void;
}

/** A divider between groups of actions. */
export interface ToolbarSeparatorItem {
  readonly kind: "separator";
  /** Key only: a separator is not an action, so it has no value to report. */
  readonly value: string;
}

/** Related actions, laid out together and optionally disabled as one. */
export interface ToolbarGroupItem {
  readonly kind: "group";
  readonly value: string;
  /** Accessible name of the group, when it has one worth announcing. */
  readonly label?: string;
  /** Disables every entry in the group, without touching the others. */
  readonly disabled?: boolean;
  readonly items: readonly ToolbarItem[];
}

/** One entry in the toolbar. */
export type ToolbarItem =
  | ToolbarButtonItem
  | ToolbarLinkItem
  | ToolbarInputItem
  | ToolbarSeparatorItem
  | ToolbarGroupItem;

/** Every entry that can take focus, depth first: groups are flat to the engine. */
function toolbarEntries(items: readonly ToolbarItem[]): ToolbarItem[] {
  const entries: ToolbarItem[] = [];
  for (const item of items) {
    if (item.kind === "group") {
      entries.push(...toolbarEntries(item.items));
    } else {
      entries.push(item);
    }
  }
  return entries;
}

export const toolbar = defineComponent({
  name: "toolbar",
  props: {
    /** Which arrow pair moves; also announced to assistive technology. */
    orientation: prop.choice(["horizontal", "vertical"], "horizontal"),
    /** Disables the whole group, not just its look. */
    disabled: prop.boolean(false),
    /** Accessible name of the toolbar. */
    label: prop.text("Toolbar"),
    items: prop.list<ToolbarItem>([]),
    /** Reports an activated item. The host owns whatever that action does. */
    onClick: prop.fn<(value: string) => void>().aliasedAs("onAction"),
  },
  setup({ props }) {
    let root: HTMLElement | undefined;
    let engine: RovingFocus | undefined;
    let engineOrientation: RovingOrientation | undefined;

    const stopEngine = (): void => {
      engine?.destroy();
      engine = undefined;
      engineOrientation = undefined;
    };

    // Called from the root ref after every patch, so the engine sees the item
    // set the user sees. The view never renders tabindex: the engine owns it,
    // and a second writer would undo the tab stop on the next render.
    const syncEngine = (): void => {
      if (!root) {
        return;
      }
      const p = props.peek();
      if (p.disabled) {
        stopEngine();
        return;
      }
      if (engine && engineOrientation !== p.orientation) {
        stopEngine();
      }
      if (!engine) {
        // Named rather than "the container's children": a group's entries are
        // grandchildren, and a separator is a child that must not become a stop.
        engine = createRovingFocus(root, {
          itemSelector: "[data-toolbar-item]",
          orientation: p.orientation,
          loop: false,
        });
        engineOrientation = p.orientation;
        return;
      }
      engine.refresh();
    };

    const activate = (value: string): void => {
      const p = props.peek();
      if (p.disabled) {
        return;
      }
      const entry = toolbarEntries(p.items).find((candidate) => candidate.value === value);
      if (!entry || entry.kind === "separator" || entry.disabled) {
        return;
      }
      if (entry.kind === "group") {
        return;
      }
      if (entry.kind === "input") {
        return;
      }
      p.onClick?.(value);
    };

    return {
      api: {
        /** Moves the tab stop and focus to an item, for host-driven shortcuts. */
        focusItem(value: string) {
          if (props.peek().disabled) {
            return;
          }
          const index = toolbarEntries(props.peek().items).findIndex(
            (entry) => entry.value === value,
          );
          if (index === -1) {
            return;
          }
          engine?.focus(index);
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

        const entry = (item: ToolbarItem, inDisabledGroup: boolean): Child => {
          if (item.kind === "separator") {
            // A separator is a divider, not a control: no tab stop, no value,
            // and the orientation it divides along is the toolbar's own.
            return {
              tag: "div",
              key: item.value,
              attrs: {
                role: "separator",
                "aria-orientation": p.orientation === "horizontal" ? "vertical" : "horizontal",
                "data-part": "separator",
                "data-slot": "toolbar-separator",
              },
            };
          }

          if (item.kind === "group") {
            const groupDisabled = p.disabled || inDisabledGroup || item.disabled === true;
            return {
              tag: "div",
              key: item.value,
              attrs: {
                role: "group",
                "aria-label": item.label,
                "data-part": "group",
                "data-slot": "toolbar-group",
                "data-disabled": groupDisabled ? "" : undefined,
              },
              children: item.items.map((child) => entry(child, groupDisabled)),
            };
          }

          const disabled = p.disabled || inDisabledGroup || item.disabled === true;

          if (item.kind === "input") {
            return {
              tag: "input",
              key: item.value,
              attrs: {
                type: "text",
                "aria-label": item.label,
                placeholder: item.placeholder,
                value: item.text ?? "",
                disabled: disabled ? true : undefined,
                "aria-disabled": disabled ? "true" : undefined,
                "data-value": item.value,
                "data-state": disabled ? "disabled" : "idle",
                "data-disabled": disabled ? "" : undefined,
                "data-part": "input",
                "data-slot": "toolbar-input",
                // The roving engine's item hook. An input is a stop; its arrow
                // keys stay its own (see the keydown handler).
                "data-toolbar-item": "",
              },
              on: {
                input: (event) => {
                  const target = event.target;
                  if (target instanceof HTMLInputElement && !disabled) {
                    item.onInput?.(target.value);
                  }
                },
              },
            };
          }

          const children: Child[] = [...(item.icon ?? []), item.label];

          if (item.kind === "link") {
            return {
              tag: "a",
              key: item.value,
              attrs: {
                href: disabled ? undefined : item.href,
                role: "link",
                "aria-disabled": disabled ? "true" : undefined,
                "aria-label": item.label,
                "data-value": item.value,
                "data-state": disabled ? "disabled" : "idle",
                "data-disabled": disabled ? "" : undefined,
                "data-part": "link",
                "data-slot": "toolbar-link",
                "data-toolbar-item": "",
              },
              on: {
                click: (event) => {
                  if (disabled) {
                    // A disabled link must not navigate; the browser would
                    // follow the href it can see, so both are stopped here.
                    event.preventDefault();
                    return;
                  }
                  activate(item.value);
                },
              },
              children,
            };
          }

          return {
            tag: "button",
            key: item.value,
            attrs: {
              type: "button",
              role: "button",
              "data-part": "button",
              "data-slot": "toolbar-button",
              disabled: disabled ? true : undefined,
              "aria-disabled": disabled ? "true" : undefined,
              "data-value": item.value,
              "data-state": disabled ? "disabled" : "idle",
              "data-disabled": disabled ? "" : undefined,
              "data-toolbar-item": "",
            },
            on: { click: () => activate(item.value) },
            children,
          };
        };

        return {
          tag: "div",
          attrs: {
            role: "toolbar",
            "data-slot": "toolbar",
            "aria-orientation": p.orientation,
            "aria-label": p.label,
            "aria-disabled": p.disabled ? "true" : undefined,
            "data-orientation": p.orientation,
            "data-disabled": p.disabled ? "" : undefined,
            "data-count": toolbarEntries(p.items).filter(
              (entry) => entry.kind !== "separator",
            ).length,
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
              // A native button would turn Enter/Space into a click itself;
              // handling both here means the contract is the same in jsdom, in
              // a browser and for a host that drives the api.
              if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
                return;
              }
              const target = event.target;
              const item =
                target instanceof Element ? target.closest("[data-toolbar-item]") : null;
              if (!(item instanceof HTMLElement) || !root?.contains(item)) {
                return;
              }
              // A field and a link answer Enter themselves: preventing the
              // default would stop a query being submitted and a link being
              // followed, which is exactly what those entries are for.
              if (item instanceof HTMLInputElement || item instanceof HTMLAnchorElement) {
                return;
              }
              event.preventDefault();
              activate(item.dataset.value ?? "");
            },
          },
          children: p.items.map((item) => entry(item, false)),
        };
      },
    };
  },
});

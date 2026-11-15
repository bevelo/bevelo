// A toolbar: one labelled row of actions with a single tab stop.
//
// A toolbar is a roving group, not a list of tabs: nothing is selected, so the
// component owns no state at all. The keyboard contract (one tab stop, arrows
// move, Home/End jump) lives in the shared roving engine, and the component's
// job is to describe the buttons and turn Enter/Space/click into onClick. A
// toolbar that re-implemented its own keydown handler would be the first copy of
// the engine, and menubar and pagination would be the second and third.

import { defineComponent, prop } from "../component";
import type { Child } from "../render";
import { createRovingFocus } from "../engines/roving";
import type { RovingFocus, RovingOrientation } from "../engines/roving";

/** One action in the toolbar. */
export interface ToolbarItem {
  /** Reported through onClick; also the stable key. */
  readonly value: string;
  /** Visible text and, when no icon is given, the accessible name. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Content rendered before the label; composition by description. */
  readonly icon?: readonly Child[];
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
        engine = createRovingFocus(root, { orientation: p.orientation, loop: false });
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
      const item = p.items.find((candidate) => candidate.value === value);
      if (!item || item.disabled) {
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
          const index = props.peek().items.findIndex((item) => item.value === value);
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
        const button = (item: ToolbarItem) => {
          const disabled = p.disabled || item.disabled === true;
          return {
            tag: "button",
            key: item.value,
            attrs: {
              type: "button",
              role: "button",
              "data-slot": "toolbar-button",
              disabled: disabled ? true : undefined,
              "aria-disabled": disabled ? "true" : undefined,
              "data-value": item.value,
              "data-state": disabled ? "disabled" : "idle",
              "data-disabled": disabled ? "" : undefined,
            },
            on: { click: () => activate(item.value) },
            children: [...(item.icon ?? []), item.label],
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
            "data-count": p.items.length,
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
                target instanceof Element ? target.closest("button[data-value]") : null;
              if (!(item instanceof HTMLElement) || !root?.contains(item)) {
                return;
              }
              event.preventDefault();
              activate(item.dataset.value ?? "");
            },
          },
          children: p.items.map(button),
        };
      },
    };
  },
});

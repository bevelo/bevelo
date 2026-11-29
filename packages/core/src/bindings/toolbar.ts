// Toolbar as a composable DOM behavior. The binding owns the toolbar role,
// orientation facts and one focus scope across every control. It deliberately
// does not own what those controls mean: buttons keep their activation, toggle
// groups keep pressed state through bindToggleGroup, and inputs keep their keys.
//
// @experimental — the shape may change in any minor release.

import { createRovingFocus } from "../engines/roving";
import type { RovingFocus } from "@ui-kit/dom";

/** Options for {@link bindToolbar}. */
export interface ToolbarBindingOptions {
  /** Which arrow pair moves. Defaults to horizontal. */
  readonly orientation?: "horizontal" | "vertical";
  /** Whether arrows wrap at the ends. Defaults to false. */
  readonly loop?: boolean;
  /** Accessible name written as aria-label when supplied. */
  readonly label?: string;
  /** Selector for controls. Defaults to toolbar items, buttons and button-like controls. */
  readonly itemSelector?: string;
  /** Disables arrow movement. Hosts normally disable the controls themselves too. */
  readonly disabled?: boolean | (() => boolean);
}

/** The handle a toolbar binding returns. */
export interface ToolbarBinding {
  /** Focuses one control among the items in the toolbar scope. */
  focus(index: number): void;
  /** Re-reads host-rendered controls and re-establishes exactly one tab stop. */
  refresh(): void;
  /** Removes listeners and roving-owned tabindex attributes. */
  dispose(): void;
}

const DEFAULT_ITEM_SELECTOR = "[data-toolbar-item], button, [role='button']";

/** Binds one host-rendered toolbar. */
export function bindToolbar(container: HTMLElement, options: ToolbarBindingOptions = {}): ToolbarBinding {
  const orientation = options.orientation ?? "horizontal";
  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
  const roving: RovingFocus = createRovingFocus(container, {
    itemSelector: options.itemSelector ?? DEFAULT_ITEM_SELECTOR,
    orientation,
    ...(options.loop === undefined ? {} : { loop: options.loop }),
  });

  const guard = (event: KeyboardEvent): void => {
    if (!disabled()) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft" || event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  function write(): void {
    container.setAttribute("role", "toolbar");
    container.setAttribute("data-orientation", orientation);
    container.setAttribute("aria-orientation", orientation);
    if (options.label !== undefined && options.label !== "") container.setAttribute("aria-label", options.label);
    else container.removeAttribute("aria-label");
    if (disabled()) container.setAttribute("aria-disabled", "true");
    else container.removeAttribute("aria-disabled");
    container.toggleAttribute("data-disabled", disabled());
  }

  container.addEventListener("keydown", guard, true);
  write();

  return {
    focus(index) {
      if (!disabled()) roving.focus(index);
    },
    refresh() {
      write();
      roving.refresh();
    },
    dispose() {
      container.removeEventListener("keydown", guard, true);
      roving.destroy();
    },
  };
}

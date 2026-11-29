// The input half of a combobox. bindListbox owns the rows and active descendant;
// this binding owns the field's ARIA relationship and the key policy that is
// different in a text input: printable characters and Space stay query text,
// closed Home/End stay caret keys, arrows open or move the list, Enter chooses,
// Escape and Tab close. Opening, filtering, rendering and selection remain host
// composition.
//
// @experimental — the shape may change in any minor release.

import { listIntent } from "../foundation/lists";
import { createInstanceId } from "../id";
import type { ListboxBinding } from "./listbox";

/** Why the input asked the host to open or close its popup. */
export type ComboboxInputReason = "escape-key" | "tab" | "input-change" | "input-key" | "input-click";

/** Options for {@link bindComboboxInput}. */
export interface ComboboxInputOptions {
  /** The list behavior whose rows the input drives. It should use this input as `focusOwner`. */
  readonly listbox: ListboxBinding;
  /** The element `aria-controls` names, usually the listbox or the popup around it. */
  readonly controls: HTMLElement;
  /** Current popup state, re-read on every key and refresh. */
  readonly open: () => boolean;
  /** Requests a popup state. The host decides whether and when to apply it. */
  readonly requestOpen: (open: boolean, reason: ComboboxInputReason, event?: Event) => void;
  /** Disables key and input handling. A getter is re-read on every gesture and refresh. */
  readonly disabled?: boolean | (() => boolean);
  /** Accessible name written when supplied; labelling stays the host's otherwise. */
  readonly label?: string;
}

/** The handle a combobox input binding returns. */
export interface ComboboxInputBinding {
  /** Handles one keydown and answers whether the combobox claimed it. */
  keydown(event: KeyboardEvent): boolean;
  /** Rewrites popup-facing input state after the host applies open/disabled state. A closed popup clears the active descendant. */
  refresh(): void;
  dispose(): void;
}

function isDisabled(input: HTMLInputElement | HTMLTextAreaElement, disabled: ComboboxInputOptions["disabled"]): boolean {
  return input.disabled || (typeof disabled === "function" ? disabled() : disabled === true);
}

/**
 * Binds the text input of a combobox. It does not filter text or own the popup;
 * those are deliberately separate behaviors. The input event only asks the host
 * to open, and every controlled state remains behind `open()`/`requestOpen()`.
 */
export function bindComboboxInput(
  input: HTMLInputElement | HTMLTextAreaElement,
  options: ComboboxInputOptions,
): ComboboxInputBinding {
  if (options.controls.id === "") {
    options.controls.id = `${createInstanceId("combobox")}-listbox`;
  }
  const disabled = () => isDisabled(input, options.disabled);
  let disposed = false;

  const write = (): void => {
    const open = options.open();
    if (!open) {
      options.listbox.setActive(undefined);
    }
    input.setAttribute("role", "combobox");
    input.setAttribute("autocomplete", "off");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", open ? "true" : "false");
    // The referenced list may leave the document while closed, so the
    // relationship exists only while the popup does.
    if (open) input.setAttribute("aria-controls", options.controls.id);
    else input.removeAttribute("aria-controls");
    if (!open) input.removeAttribute("aria-activedescendant");
    input.setAttribute("data-state", open ? "open" : "closed");
    input.toggleAttribute("data-disabled", disabled());
    if (options.label !== undefined && options.label !== "") input.setAttribute("aria-label", options.label);
    if (disabled()) input.setAttribute("aria-disabled", "true");
    else input.removeAttribute("aria-disabled");
  };

  const request = (open: boolean, reason: ComboboxInputReason, event: Event): void => {
    options.requestOpen(open, reason, event);
  };
  const openAtFirst = (reason: ComboboxInputReason, event: Event): void => {
    options.listbox.setActive(options.listbox.firstEnabled());
    request(true, reason, event);
  };

  const keydown = (event: KeyboardEvent): boolean => {
    if (disposed || disabled() || event.defaultPrevented || event.isComposing) return false;
    const open = options.open();

    if (event.key === "Escape") {
      if (!open) return false;
      event.preventDefault();
      request(false, "escape-key", event);
      return true;
    }
    if (event.key === "Tab") {
      if (open) request(false, "tab", event);
      return false;
    }
    if (event.altKey && event.key === "ArrowDown" && !open) {
      event.preventDefault();
      openAtFirst("input-key", event);
      return true;
    }
    if (event.altKey && event.key === "ArrowUp" && open) {
      event.preventDefault();
      request(false, "input-key", event);
      return true;
    }

    const intent = listIntent(event, { homeEnd: open });
    if (intent === undefined || intent.kind === "type") return false;

    if (intent.kind === "activate") {
      if (event.key === " " || event.key === "Spacebar") {
        // Space is text in a combobox input, never row activation.
        return false;
      }
      if (!open) {
        event.preventDefault();
        openAtFirst("input-key", event);
        return true;
      }
      return options.listbox.keydown(event);
    }

    if (!open) {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return false;
      const claimed = options.listbox.keydown(event);
      if (claimed) request(true, "input-key", event);
      return claimed;
    }
    return options.listbox.keydown(event);
  };

  const onKeydown = (event: Event): void => {
    if (event instanceof KeyboardEvent) keydown(event);
  };
  const onInput = (event: Event): void => {
    if (!disposed && !disabled() && !options.open()) request(true, "input-change", event);
  };
  const onClick = (event: Event): void => {
    if (!disposed && !disabled() && !event.defaultPrevented && !options.open()) openAtFirst("input-click", event);
  };

  input.addEventListener("keydown", onKeydown);
  input.addEventListener("input", onInput);
  input.addEventListener("click", onClick);
  write();

  return {
    keydown,
    refresh() {
      if (!disposed) write();
    },
    dispose() {
      disposed = true;
      input.removeEventListener("keydown", onKeydown);
      input.removeEventListener("input", onInput);
      input.removeEventListener("click", onClick);
    },
  };
}

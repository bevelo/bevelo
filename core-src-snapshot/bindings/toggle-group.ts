// A toggle group as a composable DOM behavior. The pressed set is the value;
// this binding owns click activation, controlled/uncontrolled writes and the
// aria-pressed/state facts. It deliberately does not own tabindex or arrows:
// a standalone group composes createRovingFocus on the group, while a group
// inside a toolbar participates in the toolbar's single roving scope instead.
// That separation is what lets one button carry toggle semantics and toolbar
// navigation without two focus systems fighting over it.
//
// @experimental — the shape may change in any minor release.

/** `single` keeps at most one value pressed; `multiple` keeps a set. */
export type ToggleGroupBindingType = "single" | "multiple";

/** Options for {@link bindToggleGroup}. */
export interface ToggleGroupBindingOptions {
  /** Controlled pressed values, or a getter re-read by gestures and `refresh()`. Undefined means uncontrolled. */
  readonly value?: readonly string[] | (() => readonly string[] | undefined);
  /** Initial uncontrolled pressed values. */
  readonly defaultValue?: readonly string[];
  /** Whether one value or a set may be pressed. Defaults to `single`. */
  readonly type?: ToggleGroupBindingType;
  /** Axis written as orientation metadata. Keyboard movement remains the composed roving behavior's job. */
  readonly orientation?: "horizontal" | "vertical";
  /** Disables the whole group. A getter is re-read on every gesture and refresh. */
  readonly disabled?: boolean | (() => boolean);
  /** Selector for buttons. Defaults to `[data-toggle-group-item]`; items inside a nested toggle group are outside this scope. */
  readonly itemSelector?: string;
  /** Button value. Defaults to `data-value`, then trimmed text. */
  readonly valueFor?: (item: HTMLElement, index: number) => string;
  /** Host-disabled answer for a button. Defaults to native disabled or the aria/data-disabled state present before this binding first writes the element. */
  readonly disabledFor?: (item: HTMLElement, index: number) => boolean;
  /** Reports the next pressed list after a press or imperative toggle, including controlled requests the binding did not apply. */
  readonly onChange?: (values: readonly string[]) => void;
}

/** The handle a toggle-group binding returns. */
export interface ToggleGroupBinding {
  /** Current pressed values, normalised. */
  values(): readonly string[];
  /** Whether one value is pressed. */
  pressed(value: string): boolean;
  /** Presses or releases one value through the same path a click takes. */
  toggle(value: string): boolean;
  /** Replaces uncontrolled pressed values without reporting a user gesture. Controlled hosts update their value and call `refresh()`. */
  setValue(values: readonly string[]): void;
  /** Re-reads controlled state and host-rendered buttons, then rewrites DOM facts. */
  refresh(): void;
  /** Removes listeners. Written attributes stay the DOM's facts. */
  dispose(): void;
}

interface ToggleGroupItem {
  readonly element: HTMLElement;
  readonly value: string;
  readonly disabled: boolean;
}

const DEFAULT_ITEM_SELECTOR = "[data-toggle-group-item]";
const GROUP_SELECTOR = "[data-toggle-group]";

function readControlled(input: ToggleGroupBindingOptions["value"]): readonly string[] | undefined {
  return typeof input === "function" ? input() : input;
}

function normalize(values: readonly string[], type: ToggleGroupBindingType): readonly string[] {
  const unique = [...new Set(values)];
  return type === "single" ? unique.slice(0, 1) : unique;
}

function defaultValueFor(element: HTMLElement, index: number): string {
  return element.getAttribute("data-value") ?? ((element.textContent ?? "").trim() || String(index));
}

function sameValues(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Binds a host-rendered toggle group. Buttons remain the host's markup; the
 * binding never writes tabindex because focus ownership is a composition
 * decision. Use one roving scope for the group itself, or one larger toolbar
 * scope that includes these buttons.
 */
export function bindToggleGroup(
  container: HTMLElement,
  options: ToggleGroupBindingOptions = {},
): ToggleGroupBinding {
  const type = options.type ?? "single";
  const orientation = options.orientation ?? "horizontal";
  const itemSelector = options.itemSelector ?? DEFAULT_ITEM_SELECTOR;
  const disabled = () => typeof options.disabled === "function" ? options.disabled() : options.disabled === true;
  const controlledInput = () => readControlled(options.value);
  const controlled = () => controlledInput() !== undefined;
  const firstInput = controlledInput();
  let uncontrolled: readonly string[] = normalize(firstInput ?? options.defaultValue ?? [], type);
  let disposed = false;
  const initiallyDisabled = new WeakMap<HTMLElement, boolean>();

  container.setAttribute("data-toggle-group", "");

  const values = () => normalize(controlledInput() ?? uncontrolled, type);

  const elementDisabled = (element: HTMLElement, index: number): boolean => {
    if (options.disabledFor !== undefined) return options.disabledFor(element, index);
    if ((element as HTMLButtonElement).disabled === true || element.hasAttribute("data-toggle-disabled")) return true;
    const seen = initiallyDisabled.get(element);
    if (seen !== undefined) return seen;
    // aria/data-disabled are both host input and this binding's output. The
    // first read is the host's; after that the output must not feed back into
    // the input every refresh.
    const initial = element.getAttribute("aria-disabled") === "true" || element.hasAttribute("data-disabled");
    initiallyDisabled.set(element, initial);
    return initial;
  };

  const items = (): ToggleGroupItem[] =>
    [...container.querySelectorAll<HTMLElement>(itemSelector)]
      .filter((element) => element.closest(GROUP_SELECTOR) === container)
      .map((element, index) => ({
        element,
        value: (options.valueFor ?? defaultValueFor)(element, index),
        disabled: elementDisabled(element, index),
      }));

  function write(): void {
    container.setAttribute("role", "group");
    container.setAttribute("aria-orientation", orientation);
    container.setAttribute("data-orientation", orientation);
    container.setAttribute("data-type", type);
    container.toggleAttribute("data-disabled", disabled());

    const pressed = new Set(values());
    for (const item of items()) {
      if (item.element instanceof HTMLButtonElement && !item.element.hasAttribute("type")) {
        item.element.type = "button";
      }
      const isPressed = pressed.has(item.value);
      const isDisabled = disabled() || item.disabled;
      item.element.setAttribute("aria-pressed", isPressed ? "true" : "false");
      item.element.setAttribute("data-state", isPressed ? "on" : "off");
      if (isDisabled) {
        item.element.setAttribute("aria-disabled", "true");
        item.element.setAttribute("data-disabled", "");
      } else {
        item.element.removeAttribute("aria-disabled");
        item.element.removeAttribute("data-disabled");
      }
    }
  }

  function toggle(value: string): boolean {
    if (disposed) return false;
    const item = items().find((entry) => entry.value === value);
    if (item === undefined || disabled() || item.disabled) return false;

    const current = values();
    let next: readonly string[];
    if (current.includes(value)) {
      next = current.filter((entry) => entry !== value);
    } else if (type === "single") {
      next = [value];
    } else {
      next = [...current, value];
    }
    next = normalize(next, type);
    if (!sameValues(current, next)) {
      if (!controlled()) {
        uncontrolled = next;
      }
      write();
      options.onChange?.([...next]);
    }
    return true;
  }

  const onClick = (event: MouseEvent): void => {
    if (disposed) return;
    const target = event.target instanceof Element ? event.target : undefined;
    const element = target?.closest<HTMLElement>(itemSelector);
    if (element === undefined || element === null || !container.contains(element)) return;
    if (element.closest(GROUP_SELECTOR) !== container) return;
    const item = items().find((entry) => entry.element === element);
    if (item === undefined) return;
    if (disabled() || item.disabled) {
      // aria-disabled does not provide the browser's native click guard.
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    toggle(item.value);
  };

  container.addEventListener("click", onClick, true);
  write();

  return {
    values,
    pressed(value) {
      return values().includes(value);
    },
    toggle,
    setValue(next) {
      if (controlled()) return;
      uncontrolled = normalize(next, type);
      write();
    },
    refresh() {
      write();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      container.removeEventListener("click", onClick, true);
    },
  };
}

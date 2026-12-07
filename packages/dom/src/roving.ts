// A roving-tabindex engine: one tab stop for a group, arrows move it.
//
// Toolbars, menubars, radio-style groups and pagination all need the same
// keyboard contract, and the kit's rule is that a shared interaction lives in
// one place instead of a keydown handler copied per component. The engine reads
// and writes the DOM (tabindex and focus) but owns no state of its own beyond
// "what had focus last", so it runs in jsdom with no component, no signals and
// no machine.
//
// The tab stop is a property of the container, not of the items: the view never
// renders tabindex on a roving item, because the engine would fight the patch on
// the next render. A component therefore marks its items (or names a selector)
// and calls refresh() once the DOM has changed.
//
// @stable — follows semver.

export type RovingOrientation = "horizontal" | "vertical";

export interface RovingFocusOptions {
  /** Selector for the items. Defaults to the container's element children. */
  readonly itemSelector?: string;
  /** Which arrow pair moves. Defaults to horizontal. */
  readonly orientation?: RovingOrientation;
  /** Whether the ends wrap. Defaults to false, which clamps at the ends. */
  readonly loop?: boolean;
  /**
   * Whether movement stops on disabled items, as a menu's does so a person can
   * hear that a command exists but is unavailable. Defaults to false.
   */
  readonly focusableWhenDisabled?: boolean;
  /**
   * Whether a chosen item — pressed, checked, selected or the current page —
   * claims the tab stop ahead of the first enabled one. Defaults to true. A
   * toolbar turns it off: a pressed toggle is still just an item there, so Tab
   * lands where the group's own rules put it.
   */
  readonly chooses?: boolean;
  /**
   * Whether one item carries the group's tab stop. False keeps every item at
   * tabindex -1, for a group Tab never enters, like an open menu, so moving
   * through it writes nothing. Defaults to true.
   */
  readonly tabStop?: boolean;
  /**
   * Asked before a key is handled, with the item focus is on. True leaves the
   * key to that item, so a text field keeps the arrows that move its caret.
   */
  readonly keeps?: (item: HTMLElement, event: KeyboardEvent) => boolean;
  /**
   * Whether an arrow, Home or End only moves when the key was pressed on an
   * item itself, so a control inside an item keeps the keys it needs. A held
   * Shift is left alone too, since it is a selection gesture. Defaults to
   * false, which moves from anywhere inside the group.
   */
  readonly itemTargetOnly?: boolean;
  /**
   * Whether Page Down and Page Up move to the next and previous item, from
   * anywhere inside one, as the feed pattern asks. They never wrap. Defaults
   * to false, which leaves the keys to the page.
   */
  readonly pageKeys?: boolean;
  /** Called after a keyboard move lands on an item, never for a pointer focus. */
  readonly onFocus?: (item: HTMLElement, event: KeyboardEvent) => void;
}

/** A text field's caret, as the keep rule reads it. */
interface CaretState {
  readonly start: number | null;
  readonly end: number | null;
  readonly length: number;
  readonly rtl: boolean;
  /** Whether Up and Down move the caret rather than leaving the field. */
  readonly usesUpDown: boolean;
}

function caretOf(el: Element): CaretState | undefined {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    return undefined;
  }
  return {
    start: el.selectionStart,
    end: el.selectionEnd,
    length: el.value.length,
    rtl: isRtlElement(el),
    usesUpDown: el instanceof HTMLTextAreaElement || el.type === "number",
  };
}

/**
 * Whether a key belongs to the caret of the text field it was pressed in.
 *
 * Home and End always move the caret. A horizontal arrow does while the caret
 * can still travel the way it points, or while text is selected; at the end it
 * points at, the key is free for whatever moves between the fields' neighbours.
 * A field with no caret at all, like a checkbox, keeps no arrow.
 */
export function fieldKeepsCaretKey(event: KeyboardEvent, el: Element): boolean {
  const caret = caretOf(el);
  if (caret === undefined) {
    return false;
  }
  if (event.key === "Home" || event.key === "End") {
    return true;
  }
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    return caret.usesUpDown;
  }
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
    return false;
  }
  if (caret.start === null || caret.end === null) {
    return false;
  }
  if (caret.start !== caret.end) {
    return true;
  }
  const backward = event.key === (caret.rtl ? "ArrowRight" : "ArrowLeft");
  return backward ? caret.start > 0 : caret.end < caret.length;
}

/**
 * Puts a text field's caret at the end a move pointed at, so pressing the same
 * key again travels on instead of walking back through the text.
 */
export function placeFieldCaret(el: Element, atEnd: boolean): void {
  if (
    !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) ||
    el.selectionStart === null
  ) {
    return;
  }
  const at = atEnd ? el.value.length : 0;
  el.setSelectionRange(at, at);
}

/**
 * The writing direction an element sits in: computed CSS first, then the
 * nearest `dir`, because a stylesheet can set the direction without the
 * attribute and jsdom answers neither reliably.
 */
function isRtlElement(el: Element): boolean {
  if (typeof getComputedStyle === "function") {
    try {
      const direction = getComputedStyle(el).direction;
      if (direction === "rtl" || direction === "ltr") {
        return direction === "rtl";
      }
    } catch {
      // A detached node has no computed style; the attribute answers instead.
    }
  }
  return el.closest("[dir]")?.getAttribute("dir")?.toLowerCase() === "rtl";
}

export interface RovingFocus {
  /**
   * Stops moving focus (removes the listeners) and leaves tabindex alone.
   * Returns the element that still carries the tab stop, so a host that
   * disables a group can put focus somewhere sensible afterwards.
   */
  stop(): HTMLElement | undefined;
  /** Focuses the item at this index among all items (not only enabled ones). */
  focus(index: number): void;
  /** Re-reads the items and re-establishes exactly one tab stop. */
  refresh(): void;
  /** Stops the engine and removes the tabindex attributes it wrote. */
  destroy(): void;
}

const DEFAULT_ORIENTATION: RovingOrientation = "horizontal";
const DEFAULT_LOOP = false;

/**
 * The items a roving group treats as "chosen".
 *
 * aria-current is included because a pagination's current page is the tab stop
 * even though its role carries no checked/selected state; without it the first
 * page would win and a user tabbing in would land away from the page they are
 * on. A timeline's current step is the same case.
 */
const CHOSEN_SELECTOR =
  '[aria-checked="true"], [aria-pressed="true"], [aria-selected="true"], [aria-current="page"], [aria-current="step"]';

// Writes only a change, so moving the tab stop touches the two items it moves between.
function writeTabIndex(item: HTMLElement, value: string): void {
  if (item.getAttribute("tabindex") !== value) {
    item.setAttribute("tabindex", value);
  }
}

function isDisabled(item: HTMLElement): boolean {
  return item.hasAttribute("disabled") || item.getAttribute("aria-disabled") === "true";
}

/**
 * Creates a roving-focus engine over the items inside `container`.
 *
 * Exactly one item carries tabindex=0 at any time: the item that had focus
 * last, else the chosen item, else the first enabled one. Disabled items are
 * skipped by every movement. A container whose items are all disabled has no tab
 * stop at all — the honest answer, rather than a stop that goes nowhere.
 */
export function createRovingFocus(
  container: HTMLElement,
  options: RovingFocusOptions = {},
): RovingFocus {
  const orientation = options.orientation ?? DEFAULT_ORIENTATION;
  const loop = options.loop ?? DEFAULT_LOOP;
  let stopped = false;
  let destroyed = false;
  // The item the user focused last; only a focus event or a keyboard move writes
  // it. A host that changes the selected item while nobody is focused must not
  // be treated as "the user went there".
  let lastFocused: HTMLElement | undefined;
  // The item carrying tabindex=0. Kept apart from lastFocused so refresh() can
  // follow a changed selection until the user actually focuses something.
  let tabStopItem: HTMLElement | undefined;

  const items = (): HTMLElement[] => {
    if (options.itemSelector === undefined) {
      const children = container.children;
      const out: HTMLElement[] = [];
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (child instanceof HTMLElement) {
          out.push(child);
        }
      }
      return out;
    }
    return [...container.querySelectorAll<HTMLElement>(options.itemSelector)];
  };

  const focusableWhenDisabled = options.focusableWhenDisabled ?? false;
  // Items the page hides with the `hidden` attribute are never stops.
  const isSkipped = (item: HTMLElement): boolean =>
    item.hidden || (!focusableWhenDisabled && isDisabled(item));

  const enabledItems = (list: readonly HTMLElement[]): HTMLElement[] => {
    const out: HTMLElement[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      if (!isSkipped(item)) {
        out.push(item);
      }
    }
    return out;
  };

  const chosenItem = (list: readonly HTMLElement[]): HTMLElement | undefined =>
    list.find((item) => item.matches(CHOSEN_SELECTOR));

  const stopValue = options.tabStop === false ? "-1" : "0";
  const setTabStop = (list: readonly HTMLElement[], target: HTMLElement): void => {
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      writeTabIndex(item, item === target ? stopValue : "-1");
    }
  };

  const clearTabStop = (list: readonly HTMLElement[]): void => {
    for (let i = 0; i < list.length; i += 1) {
      writeTabIndex(list[i]!, "-1");
    }
  };

  const itemOf = (list: readonly HTMLElement[], target: EventTarget | null): HTMLElement | undefined => {
    if (!(target instanceof Element)) {
      return undefined;
    }
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      if (item === target || item.contains(target)) {
        return item;
      }
    }
    return undefined;
  };

  const focusedItem = (list: readonly HTMLElement[]): HTMLElement | undefined => {
    const active = document.activeElement;
    if (active instanceof Element) {
      const hit = itemOf(list, active);
      if (hit !== undefined) {
        return hit;
      }
      // Focus is in the group but on no item, as a menu panel focused on its
      // own is, and no item has ever had it: an arrow enters the items from the
      // edge it points at rather than carrying on from the tab stop, which the
      // group wrote and nobody has visited.
      if (lastFocused === undefined && (active === container || container.contains(active))) {
        return undefined;
      }
    }
    if (lastFocused !== undefined && list.includes(lastFocused)) {
      return lastFocused;
    }
    if (tabStopItem !== undefined && list.includes(tabStopItem)) {
      return tabStopItem;
    }
    return undefined;
  };

  const focusItem = (list: readonly HTMLElement[], item: HTMLElement, event: KeyboardEvent): void => {
    lastFocused = item;
    tabStopItem = item;
    setTabStop(list, item);
    item.focus();
    options.onFocus?.(item, event);
  };

  const step = (delta: 1 | -1, event: KeyboardEvent, list: readonly HTMLElement[]): void => {
    const active = document.activeElement;
    const activeEl = active instanceof Element ? active : null;
    const enabled: HTMLElement[] = [];
    let activeHit: HTMLElement | undefined;
    let activeEnabledIndex = -1;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      if (activeEl !== null && activeHit === undefined && (item === activeEl || item.contains(activeEl))) {
        activeHit = item;
      }
      if (!isSkipped(item)) {
        if (item === activeHit) {
          activeEnabledIndex = enabled.length;
        }
        enabled.push(item);
      }
    }
    if (enabled.length === 0) {
      return;
    }
    let current = activeHit;
    let index = activeEnabledIndex;
    if (current === undefined) {
      if (
        activeEl !== null &&
        lastFocused === undefined &&
        (activeEl === container || container.contains(activeEl))
      ) {
        current = undefined;
      } else if (lastFocused !== undefined && list.includes(lastFocused)) {
        current = lastFocused;
      } else if (tabStopItem !== undefined && list.includes(tabStopItem)) {
        current = tabStopItem;
      }
      if (current !== undefined) {
        index = enabled.indexOf(current);
      }
    }
    let target: HTMLElement | undefined;
    if (index === -1) {
      // Nothing enabled has focus yet: an arrow enters the group from the edge
      // it points at, which is also what a first press on the container does.
      target = delta > 0 ? enabled[0] : enabled[enabled.length - 1];
    } else {
      let next = index + delta;
      if (next < 0 || next >= enabled.length) {
        if (!loop) {
          return;
        }
        next = (next + enabled.length) % enabled.length;
      }
      target = enabled[next];
      if (target === current) {
        return;
      }
    }
    if (target) {
      focusItem(list, target, event);
    }
  };

  const edge = (to: "first" | "last", event: KeyboardEvent, list: readonly HTMLElement[]): void => {
    let target: HTMLElement | undefined;
    if (to === "first") {
      for (let i = 0; i < list.length; i += 1) {
        const item = list[i]!;
        if (!isSkipped(item)) {
          target = item;
          break;
        }
      }
    } else {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const item = list[i]!;
        if (!isSkipped(item)) {
          target = item;
          break;
        }
      }
    }
    if (!target || target === focusedItem(list)) {
      return;
    }
    focusItem(list, target, event);
  };

  const page = (delta: 1 | -1, event: KeyboardEvent, list: readonly HTMLElement[]): void => {
    const enabled = enabledItems(list);
    const from = itemOf(enabled, event.target);
    const target = from === undefined ? undefined : enabled[enabled.indexOf(from) + delta];
    if (!target) {
      return;
    }
    event.preventDefault();
    focusItem(list, target, event);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (stopped || destroyed || event.defaultPrevented) {
      return;
    }
    let list: HTMLElement[] | undefined;
    const getList = (): HTMLElement[] => (list ??= items());

    if (options.keeps !== undefined) {
      const current = itemOf(getList(), document.activeElement);
      if (current !== undefined && options.keeps(current, event)) {
        return;
      }
    }
    const key = event.key;
    const isPage =
      (options.pageKeys ?? false) &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      (key === "PageDown" || key === "PageUp");
    const isArrow =
      orientation === "vertical"
        ? key === "ArrowDown" || key === "ArrowUp"
        : key === "ArrowRight" || key === "ArrowLeft";
    const isEdge = key === "Home" || key === "End";
    if (!isPage && !isArrow && !isEdge) {
      return;
    }
    if (isPage) {
      page(key === "PageDown" ? 1 : -1, event, getList());
      return;
    }
    if ((options.itemTargetOnly ?? false) && (event.shiftKey || !getList().includes(event.target as HTMLElement))) {
      return;
    }
    if (isArrow) {
      // Read direction at event time so moving between LTR and RTL subtrees stays accurate.
      const forward =
        orientation === "vertical" ? "ArrowDown" : isRtlElement(container) ? "ArrowLeft" : "ArrowRight";
      // preventDefault even when the movement clamps: at the end of a toolbar an
      // arrow must not start scrolling the page instead.
      event.preventDefault();
      step(key === forward ? 1 : -1, event, getList());
      return;
    }
    event.preventDefault();
    edge(key === "Home" ? "first" : "last", event, getList());
  };

  // Pointer focus and Tab both land on an item without a keydown; tracking them
  // makes "the last focused item" true for every way focus arrives.
  const onFocusIn = (event: FocusEvent): void => {
    if (stopped || destroyed) {
      return;
    }
    const list = items();
    const item = itemOf(list, event.target);
    if (!item || isSkipped(item)) {
      return;
    }
    lastFocused = item;
    tabStopItem = item;
    setTabStop(list, item);
  };

  container.addEventListener("keydown", onKeyDown);
  container.addEventListener("focusin", onFocusIn);

  const refresh = (): void => {
    if (destroyed) {
      return;
    }
    const list = items();
    if (list.length === 0) {
      lastFocused = undefined;
      tabStopItem = undefined;
      return;
    }
    const enabled = enabledItems(list);
    let target: HTMLElement | undefined;
    if (lastFocused && enabled.includes(lastFocused)) {
      target = lastFocused;
    }
    if (!target && options.chooses !== false) {
      target = chosenItem(enabled);
    }
    if (!target) {
      target = enabled[0];
    }
    if (!target) {
      clearTabStop(list);
      lastFocused = undefined;
      tabStopItem = undefined;
      return;
    }
    if (lastFocused !== undefined && !enabled.includes(lastFocused)) {
      lastFocused = undefined;
    }
    tabStopItem = target;
    setTabStop(list, target);
  };

  // Establish the tab stop immediately: a group is usable before anyone touches
  // it, and a component that forgot to call refresh still starts correct.
  refresh();

  const stop = (): HTMLElement | undefined => {
    const current = items().find((item) => item.getAttribute("tabindex") === "0");
    if (!stopped) {
      stopped = true;
      container.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("focusin", onFocusIn);
    }
    return current;
  };

  return {
    stop,
    focus(index) {
      if (destroyed) {
        return;
      }
      const list = items();
      const item = list[index];
      if (!item || isSkipped(item)) {
        return;
      }
      lastFocused = item;
      tabStopItem = item;
      setTabStop(list, item);
      item.focus();
    },
    refresh,
    destroy() {
      if (destroyed) {
        return;
      }
      // Stop first so a focus event fired by a later teardown cannot write a
      // tabindex back after the cleanup below.
      stop();
      destroyed = true;
      for (const item of items()) {
        item.removeAttribute("tabindex");
      }
      lastFocused = undefined;
      tabStopItem = undefined;
    },
  };
}

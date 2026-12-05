// The DOM side of a toast region: default styles, stacking variables, swipe
// tracking, the user's attention, the shortcut and where focus goes when a
// focused toast closes. The region's api calls these from its bindings.
//
// Internal module: not a public subpath.

/** A direction a swipe can dismiss toward. */
export type ToastSwipeDirection = "up" | "down" | "left" | "right";

// Defaults for the region and its list, in the lowest cascade layer with zero
// specificity, so any class replaces them: enough for an unstyled region to
// show its toasts in the corner, inside the safe area.
const TOAST_DEFAULTS_ID = "bevelo-toast-defaults";
const TOAST_DEFAULTS = `@layer bevelo {
:where([data-slot="toast-region"]) { position: fixed; z-index: 2147483000; display: flex; flex-direction: column; max-width: 100vw }
:where([data-slot="toast-region"][data-side="bottom"]) { top: auto; bottom: env(safe-area-inset-bottom, 0px) }
:where([data-slot="toast-region"][data-side="top"]) { bottom: auto; top: env(safe-area-inset-top, 0px) }
:where([data-slot="toast-region"][data-align="start"]) { inset-inline-start: env(safe-area-inset-left, 0px) }
:where([data-slot="toast-region"][data-align="end"]) { inset-inline-end: env(safe-area-inset-right, 0px) }
:where([data-slot="toast-region"][data-align="center"]) { left: 50%; translate: -50% 0 }
:where([data-slot="toast-list"]) { margin: 0; padding: 0; list-style: none }
}`;

/** Adds the region's default styles to a document once, after the popover reset. */
export function addToastStyles(doc: Document): void {
  if (doc.getElementById(TOAST_DEFAULTS_ID) !== null) {
    return;
  }
  const container = doc.head ?? doc.documentElement;
  if (container === null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = TOAST_DEFAULTS_ID;
  style.textContent = TOAST_DEFAULTS;
  container.append(style);
}

/**
 * Where a toast can be swiped to dismiss it: toward the edge its region sits
 * on, and toward the side it's aligned to. `start` and `end` follow the
 * writing direction.
 */
export function swipeDirections(
  side: "top" | "bottom",
  align: "start" | "center" | "end",
  rtl: boolean,
): ToastSwipeDirection[] {
  const directions: ToastSwipeDirection[] = [side === "top" ? "up" : "down"];
  if (align === "end") {
    directions.push(rtl ? "left" : "right");
  }
  if (align === "start") {
    directions.push(rtl ? "right" : "left");
  }
  return directions;
}

/**
 * The stacking variables for each shown toast, newest first: its position
 * and how far the toasts in front of it reach (the sum of their heights).
 * Closing toasts keep the place they had, so the rest close up around them.
 */
export function stackLayout(
  toasts: readonly { readonly id: string; readonly index: number; readonly leaving: boolean }[],
  heights: ReadonlyMap<string, number>,
): { layout: Map<string, { index: number; offset: number }>; total: number; front: number | undefined } {
  let offset = 0;
  const layout = new Map<string, { index: number; offset: number }>();
  for (const toast of toasts) {
    if (toast.leaving) {
      continue;
    }
    layout.set(toast.id, { index: toast.index, offset });
    offset += heights.get(toast.id) ?? 0;
  }
  const front = toasts.find((toast) => !toast.leaving);
  return { layout, total: offset, front: front === undefined ? 0 : heights.get(front.id) };
}

/**
 * A toast's border-box height with its content laid out freely, whatever
 * height the stack gives it, so the stack can animate between known heights.
 */
export function naturalHeight(el: HTMLElement): number {
  const { style } = el;
  const value = style.getPropertyValue("height");
  const priority = style.getPropertyPriority("height");
  style.setProperty("height", "auto", "important");
  const view = el.ownerDocument.defaultView ?? window;
  const css = view.getComputedStyle(el);
  let height = parseFloat(css.height);
  if (css.boxSizing !== "border-box") {
    height +=
      parseFloat(css.paddingTop) +
      parseFloat(css.paddingBottom) +
      parseFloat(css.borderTopWidth) +
      parseFloat(css.borderBottomWidth);
  }
  style.setProperty("height", value, priority);
  // Read again with its height back, so the next change transitions from it rather than from auto.
  void view.getComputedStyle(el).height;
  return height;
}

/** Writes a height as a pixel variable; an element with no layout keeps it unset. */
export function writeHeight(el: HTMLElement, name: string, height: number): void {
  if (Number.isNaN(height)) {
    el.style.removeProperty(name);
  } else {
    el.style.setProperty(name, `${String(height)}px`);
  }
}

/**
 * Where focus goes when the focused toast closes: the next toast, else the
 * one before it, else back where it was before it entered the region.
 */
export function focusAfterClose<T>(toasts: readonly T[], closing: T, fallback: T | undefined): T | undefined {
  const index = toasts.indexOf(closing);
  const rest = toasts.filter((toast) => toast !== closing);
  if (rest.length === 0) {
    return fallback;
  }
  return rest[Math.min(Math.max(index, 0), rest.length - 1)];
}

/** Whether a press landed on selectable text. A mouse drag that starts there selects it instead of swiping. */
export function pressedText(event: PointerEvent): boolean {
  const doc = (event.target as Node | null)?.ownerDocument;
  if (doc === undefined || doc === null) {
    return false;
  }
  const { clientX: x, clientY: y } = event;
  const withCaret = doc as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const caret = withCaret.caretPositionFromPoint?.(x, y);
  const node = caret ? caret.offsetNode : withCaret.caretRangeFromPoint?.(x, y)?.startContainer;
  if (node?.nodeType !== Node.TEXT_NODE) {
    return false;
  }
  const view = doc.defaultView ?? window;
  for (let el = node.parentElement; el !== null; el = el.parentElement) {
    const css = view.getComputedStyle(el) as CSSStyleDeclaration & { webkitUserSelect?: string };
    const value = css.userSelect || css.webkitUserSelect;
    if (value === "none") {
      return false;
    }
    if (value && value !== "auto") {
      break;
    }
  }
  const range = doc.createRange();
  range.selectNodeContents(node);
  return Array.from(range.getClientRects()).some(
    (rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
  );
}

const SLOP = 8;

function along(direction: ToastSwipeDirection, x: number, y: number): number {
  if (direction === "up") {
    return -y;
  }
  if (direction === "down") {
    return y;
  }
  return direction === "left" ? -x : x;
}

function resist(distance: number): number {
  return Math.sign(distance) * 4 * Math.log1p(Math.abs(distance) / 4);
}

/** Where a swiped toast shows: freely toward an allowed direction, resisting on the rest of that axis. */
export function swipeOffset(
  x: number,
  y: number,
  axis: "x" | "y",
  directions: readonly ToastSwipeDirection[],
): { x: number; y: number } {
  const free = (value: number, negative: ToastSwipeDirection, positive: ToastSwipeDirection): number =>
    (value < 0 && directions.includes(negative)) || (value > 0 && directions.includes(positive))
      ? value
      : resist(value);
  return axis === "x" ? { x: free(x, "left", "right"), y: 0 } : { x: 0, y: free(y, "up", "down") };
}

/** Which direction a released swipe dismisses toward, or null when it snaps back. Velocity is in px per ms. */
export function swipeOutcome(input: {
  readonly x: number;
  readonly y: number;
  readonly velocityX: number;
  readonly velocityY: number;
  readonly directions: readonly ToastSwipeDirection[];
}): ToastSwipeDirection | null {
  for (const direction of input.directions) {
    const distance = along(direction, input.x, input.y);
    const speed = along(direction, input.velocityX, input.velocityY);
    if (distance >= 40 || (distance > SLOP && speed >= 0.3)) {
      return direction;
    }
  }
  return null;
}

/** Which axis a press moved along first: undefined while undecided, null when it has no direction there. */
export function swipeAxis(
  x: number,
  y: number,
  directions: readonly ToastSwipeDirection[],
): "x" | "y" | null | undefined {
  if (Math.hypot(x, y) < SLOP) {
    return undefined;
  }
  const axis = Math.abs(x) > Math.abs(y) ? "x" : "y";
  const allowed =
    axis === "x"
      ? directions.some((direction) => direction === "left" || direction === "right")
      : directions.some((direction) => direction === "up" || direction === "down");
  return allowed ? axis : null;
}

/** What a swipe reports. */
export interface ToastSwipeCallbacks {
  readonly onStart: () => void;
  readonly onMove: (offset: { x: number; y: number }) => void;
  readonly onEnd: (direction: ToastSwipeDirection | null, event: PointerEvent) => void;
}

/**
 * Follows a press on `el` that may become a swipe toward `directions`. It
 * stays a press until the pointer moves past a few pixels along an axis with
 * a direction, so clicks on buttons inside keep working. Then the pointer is
 * captured until it lifts. Returns a cleanup.
 */
export function trackSwipe(
  el: HTMLElement,
  down: PointerEvent,
  directions: readonly ToastSwipeDirection[],
  callbacks: ToastSwipeCallbacks,
): () => void {
  const doc = el.ownerDocument;
  const start = { x: down.clientX, y: down.clientY };
  const samples: { t: number; x: number; y: number }[] = [{ t: down.timeStamp, x: start.x, y: start.y }];
  let axis: "x" | "y" | undefined;
  const sample = (event: PointerEvent): void => {
    samples.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
    while (samples.length > 2 && event.timeStamp - samples[0]!.t > 100) {
      samples.shift();
    }
  };
  const velocity = (): { x: number; y: number } => {
    const first = samples[0]!;
    const last = samples[samples.length - 1]!;
    const dt = last.t - first.t;
    return dt <= 0 ? { x: 0, y: 0 } : { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt };
  };
  const stop = (): void => {
    doc.removeEventListener("pointermove", onMove, true);
    doc.removeEventListener("pointerup", onUp, true);
    doc.removeEventListener("pointercancel", onCancel, true);
  };
  const onMove = (event: PointerEvent): void => {
    if (event.pointerId !== down.pointerId) {
      return;
    }
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (axis === undefined) {
      const picked = swipeAxis(x, y, directions);
      if (picked === undefined) {
        return;
      }
      if (picked === null) {
        stop();
        return;
      }
      axis = picked;
      try {
        el.setPointerCapture(down.pointerId);
      } catch {
        // The pointer may already be gone.
      }
      callbacks.onStart();
    }
    sample(event);
    callbacks.onMove(swipeOffset(x, y, axis, directions));
  };
  const finish = (event: PointerEvent, canceled: boolean): void => {
    if (event.pointerId !== down.pointerId) {
      return;
    }
    stop();
    if (axis === undefined) {
      return;
    }
    sample(event);
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    const speed = velocity();
    callbacks.onEnd(
      canceled
        ? null
        : swipeOutcome({
            x: axis === "x" ? x : 0,
            y: axis === "y" ? y : 0,
            velocityX: speed.x,
            velocityY: speed.y,
            directions,
          }),
      event,
    );
  };
  const onUp = (event: PointerEvent): void => finish(event, false);
  const onCancel = (event: PointerEvent): void => finish(event, true);
  doc.addEventListener("pointermove", onMove, true);
  doc.addEventListener("pointerup", onUp, true);
  doc.addEventListener("pointercancel", onCancel, true);
  return stop;
}

/** What the attention watcher reports. */
export interface ToastAttention {
  readonly hover: (hovered: boolean) => void;
  /** `from` is where focus came from, outside the region, when it entered. */
  readonly focus: (focused: boolean, from?: HTMLElement) => void;
  readonly away: (reason: "window-blur" | "page-hide", away: boolean) => void;
}

/**
 * Follows where the user's attention is for a region: the pointer over it
 * (touch doesn't hover), focus in it, and the window or the page going away.
 * A window losing focus to an iframe on the page hasn't gone away. Returns a
 * cleanup.
 */
export function watchAttention(el: HTMLElement, report: ToastAttention): () => void {
  const doc = el.ownerDocument;
  const view = doc.defaultView ?? window;
  const onEnter = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") report.hover(true);
  };
  const onLeave = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") report.hover(false);
  };
  const onFocusIn = (event: FocusEvent): void => {
    const from = event.relatedTarget as HTMLElement | null;
    report.focus(true, from !== null && !el.contains(from) ? from : undefined);
  };
  const onFocusOut = (event: FocusEvent): void => {
    const to = event.relatedTarget as Node | null;
    if (to !== null) {
      if (!el.contains(to)) report.focus(false);
      return;
    }
    // Focus went nowhere, or a framework removed the focused element from
    // inside its own render: checked once that's done.
    queueMicrotask(() => {
      if (!doc.hasFocus() || !el.contains(doc.activeElement)) report.focus(false);
    });
  };
  const onBlur = (): void => {
    setTimeout(() => {
      if (doc.activeElement?.tagName !== "IFRAME") report.away("window-blur", true);
    });
  };
  const onFocus = (): void => report.away("window-blur", false);
  const onVisibility = (): void => report.away("page-hide", doc.visibilityState === "hidden");
  el.addEventListener("pointerenter", onEnter);
  el.addEventListener("pointerleave", onLeave);
  el.addEventListener("focusin", onFocusIn);
  el.addEventListener("focusout", onFocusOut);
  view.addEventListener("blur", onBlur);
  view.addEventListener("focus", onFocus);
  doc.addEventListener("visibilitychange", onVisibility);
  if (doc.visibilityState === "hidden") {
    report.away("page-hide", true);
  }
  return () => {
    el.removeEventListener("pointerenter", onEnter);
    el.removeEventListener("pointerleave", onLeave);
    el.removeEventListener("focusin", onFocusIn);
    el.removeEventListener("focusout", onFocusOut);
    view.removeEventListener("blur", onBlur);
    view.removeEventListener("focus", onFocus);
    doc.removeEventListener("visibilitychange", onVisibility);
  };
}

const MODIFIERS: Readonly<Record<string, "alt" | "ctrl" | "shift" | "meta">> = {
  alt: "alt",
  option: "alt",
  ctrl: "ctrl",
  control: "ctrl",
  shift: "shift",
  meta: "meta",
  cmd: "meta",
  command: "meta",
};

const ARIA_MODIFIERS = { alt: "Alt", ctrl: "Control", shift: "Shift", meta: "Meta" } as const;

function parseShortcut(shortcut: string): { mods: Set<"alt" | "ctrl" | "shift" | "meta">; key: string } | undefined {
  const tokens = shortcut.split("+").map((token) => token.trim()).filter(Boolean);
  const key = tokens.pop();
  if (key === undefined) {
    return undefined;
  }
  const mods = new Set<"alt" | "ctrl" | "shift" | "meta">();
  for (const token of tokens) {
    const mod = MODIFIERS[token.toLowerCase()];
    if (mod === undefined) {
      return undefined;
    }
    mods.add(mod);
  }
  return { mods, key };
}

/** The `aria-keyshortcuts` value for a shortcut like `"alt+t"`: `"Alt+T"`. */
export function ariaKeyshortcuts(shortcut: string): string | undefined {
  const parsed = parseShortcut(shortcut);
  if (parsed === undefined) {
    return undefined;
  }
  const key = parsed.key.length === 1 ? parsed.key.toUpperCase() : parsed.key.charAt(0).toUpperCase() + parsed.key.slice(1);
  return [...[...parsed.mods].map((mod) => ARIA_MODIFIERS[mod]), key].join("+");
}

/** Whether a key event is a shortcut like `"F6"` or `"alt+t"`. */
export function matchesToastShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parsed = parseShortcut(shortcut);
  if (parsed === undefined) {
    return false;
  }
  const { mods, key } = parsed;
  if (
    event.altKey !== mods.has("alt") ||
    event.ctrlKey !== mods.has("ctrl") ||
    event.metaKey !== mods.has("meta") ||
    event.shiftKey !== mods.has("shift")
  ) {
    return false;
  }
  const wanted = key.toLowerCase();
  if (event.key.toLowerCase() === wanted) {
    return true;
  }
  // With a modifier the key may type another character, like Option+T on a Mac.
  return wanted.length === 1 && (event.code === `Key${wanted.toUpperCase()}` || event.code === `Digit${wanted}`);
}

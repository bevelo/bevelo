// A region that shows a toast queue: what's on screen, for how long, how it's
// announced and where focus goes. The queue is in `toast-queue.ts`, the DOM
// helpers in `bindings/toast-region-behavior.ts`.
//
// Toasts are list items in a list inside a region landmark. The region is a
// landmark only while it has toasts, sits in the top layer so it shows above
// modal dialogs, and is a persistent layer, so a modal opened after it leaves
// it usable. Toasts are announced through the page's live regions, never by
// the region itself, so nothing is read twice. Toasts beyond `maxVisible`
// wait, with their timers stopped, until there is room.
//
// Internal module: re-exported from `primitives/toast`.

import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { ENDING_STYLE_ATTRIBUTE } from "@bevelo/runtime";
import {
  activeElement,
  announce,
  beginEnter,
  bindPersistentLayer,
  prepareAnnouncements,
  promoteTopLayer,
  tabOrder,
  whenSettled,
} from "@bevelo/dom";
import {
  addToastStyles,
  ariaKeyshortcuts,
  focusAfterClose,
  matchesToastShortcut,
  naturalHeight,
  pressedText,
  stackLayout,
  swipeDirections,
  trackSwipe,
  watchAttention,
  writeHeight,
} from "../bindings/toast-region-behavior";
import { closeQueuedToast, createToastQueue } from "./toast-queue";
import type { QueuedToast, ToastDismissReason, ToastQueue } from "./toast-queue";

/** A toast as the region renders it. */
export interface ToastRegionItem<Content = unknown> {
  readonly toast: QueuedToast<Content>;
  /** Its place in the stack, 0 for the newest. A closing toast keeps the place it had. */
  readonly index: number;
  /** Whether it's animating out, closed or pushed past `maxVisible`. */
  readonly leaving: boolean;
}

/** An action or close button's state. */
export interface ToastButtonState {
  /** Whether a Promise its handler returned is still running. */
  readonly pending: boolean;
  /** Why its handler failed, until it's pressed again. */
  readonly error?: unknown;
}

/** Why a region's timers are paused. */
export type ToastPauseReason = "item-hover" | "focus-in" | "window-blur" | "page-hide" | "swipe" | (string & {});

export type ToastRegionOptions = {
  /** The queue it shows. */
  toaster: ToastQueue<unknown> | undefined;
  /** The edge of the viewport it sits on. Swiping toward it dismisses a toast. */
  side: "top" | "bottom";
  /** Where along that edge; `start` and `end` follow the writing direction. */
  align: "start" | "center" | "end";
  /** How many toasts show at once. */
  maxVisible: number;
  /** Whether the stack is always expanded. */
  expanded: boolean;
  /** The key that moves focus into the region and back. `null` turns it off. */
  shortcut: string | null;
  /** The region's accessible name. */
  label: string;
  /** Prefix for the ids the parts link with. */
  idSeed: string;
};

export type ToastRegionState = {
  /** The toasts to render, newest first, including ones animating out. */
  items: readonly ToastRegionItem[];
  hovered: boolean;
  focused: boolean;
  /** Pending and failed action and close buttons, by part key. */
  buttons: Readonly<Record<string, ToastButtonState>>;
  /** Which toasts render a title and a description, by toast id. */
  labelled: Readonly<Record<string, { readonly title?: boolean; readonly description?: boolean }>>;
};

export type ToastRegionApi = {
  /** Moves focus to the newest toast, or back where it was when focus is already in the region. */
  focus(): boolean;
  /** Pauses every timer in the region for a reason, until `resume(reason)`. */
  pause(reason: ToastPauseReason): void;
  /** Clears one pause reason. Timers run again once no reason is left. */
  resume(reason: ToastPauseReason): void;
  /** Closes a toast, as its close button does. */
  dismiss(id: string): void;
  /**
   * Runs an action or close button's handler. A returned Promise marks the
   * button pending and holds the toast open until it settles.
   */
  press(
    key: string,
    toastId: string,
    handler: ((event?: Event) => unknown) | undefined,
    dismiss: boolean,
    reason: "action" | "close-press",
    event?: Event,
  ): void;
  /** The queue the region follows. */
  toaster(): ToastQueue<unknown>;
};

/** The internal side of the api, for the parts' bindings. */
type ToastRegionInternals = {
  bindRegion(el: HTMLElement): () => void;
  bindToast(el: HTMLElement, toastId: string): () => void;
  bindText(el: HTMLElement, toastId: string, slot: "title" | "description"): () => void;
  regionKeydown(event: KeyboardEvent): void;
  toastKeydown(event: KeyboardEvent, toastId: string): void;
};

const internals = new WeakMap<object, ToastRegionInternals>();

function internalsOf(api: object): ToastRegionInternals {
  return internals.get(api)!;
}

/** The toast id a part address names: an action or close button's scope is `<toast id>\u001f<button key>`. */
export function toastIdOfScope(scope: string | undefined): string {
  return (scope ?? "").split("\u001f")[0] ?? "";
}

const findItem = (items: readonly ToastRegionItem[], id: string): ToastRegionItem | undefined =>
  items.find((item) => item.toast.id === id);

/** Whether a region has toasts to show, so it's a landmark and its shortcut works. */
export function hasToasts(items: readonly ToastRegionItem[]): boolean {
  return items.some((item) => !item.leaving);
}

const isExpanded = (state: ToastRegionState, options: ToastRegionOptions): boolean =>
  options.expanded || state.hovered || state.focused;

// Texts read one after another. One that already ends a sentence gets no
// second stop, which a screen reader would read out.
function sentences(texts: readonly string[]): string {
  return texts.reduce(
    (all, text) => (all ? `${all}${/[.!?…。！？]$/u.test(all) ? " " : ". "}${text}` : text),
    "",
  );
}

/** One countdown per shown toast, and one set of pause reasons per region. Paused time is kept, never reset. */
function createToastTimers(expire: (id: string) => boolean) {
  type Countdown = {
    version: number;
    duration: number;
    remaining: number;
    startedAt?: number | undefined;
    timer?: ReturnType<typeof setTimeout> | undefined;
  };
  type Timed = { id: string; version: number; duration: number; held: boolean };
  const countdowns = new Map<string, Countdown>();
  const reasons = new Set<string>();
  let shown: readonly Timed[] = [];

  const stop = (countdown: Countdown): void => {
    if (countdown.startedAt === undefined) {
      return;
    }
    clearTimeout(countdown.timer);
    countdown.remaining -= Date.now() - countdown.startedAt;
    countdown.startedAt = undefined;
    countdown.timer = undefined;
  };

  const start = (id: string, countdown: Countdown): void => {
    if (countdown.startedAt !== undefined || !Number.isFinite(countdown.remaining)) {
      return;
    }
    countdown.startedAt = Date.now();
    countdown.timer = setTimeout(
      () => {
        countdown.startedAt = undefined;
        countdown.timer = undefined;
        countdown.remaining = 0;
        // An `onDismiss` that cancels the close starts a new countdown.
        if (!expire(id) && countdowns.get(id) === countdown) {
          countdown.remaining = countdown.duration;
          apply();
        }
      },
      Math.max(0, countdown.remaining),
    );
  };

  function apply(): void {
    const ids = new Set(shown.map((toast) => toast.id));
    for (const [id, countdown] of countdowns) {
      // Toasts no longer shown, like ones pushed past `maxVisible`, wait with the time they have left.
      if (!ids.has(id)) {
        stop(countdown);
      }
    }
    for (const toast of shown) {
      let countdown = countdowns.get(toast.id);
      if (countdown === undefined || countdown.version !== toast.version) {
        if (countdown !== undefined) {
          stop(countdown);
        }
        countdown = { version: toast.version, duration: toast.duration, remaining: toast.duration };
        countdowns.set(toast.id, countdown);
      }
      if (reasons.size > 0 || toast.held) {
        stop(countdown);
      } else {
        start(toast.id, countdown);
      }
    }
  }

  return {
    update(next: readonly Timed[], queued: ReadonlySet<string>): void {
      shown = next;
      for (const [id, countdown] of countdowns) {
        if (!queued.has(id)) {
          stop(countdown);
          countdowns.delete(id);
        }
      }
      apply();
    },
    pause(reason: string): void {
      if (reasons.has(reason)) return;
      reasons.add(reason);
      apply();
    },
    resume(reason: string): void {
      if (!reasons.delete(reason)) return;
      apply();
    },
    destroy(): void {
      for (const countdown of countdowns.values()) stop(countdown);
      countdowns.clear();
    },
  };
}

const ATTENTION_REASONS = ["item-hover", "focus-in", "window-blur", "page-hide"] as const;

export const toastRegionPrimitive = definePrimitive<ToastRegionOptions, ToastRegionState, ToastRegionApi>({
  name: "toast-region",
  defaults: {
    side: "bottom",
    align: "end",
    maxVisible: 3,
    expanded: false,
    shortcut: "F6",
    label: "Notifications",
    idSeed: "toast",
  },
  options: {
    toaster: "value",
    side: "string",
    align: "string",
    maxVisible: "number",
    expanded: "boolean",
    shortcut: "value",
    label: "string",
    idSeed: "string",
  },
  state: () => ({ items: [], hovered: false, focused: false, buttons: {}, labelled: {} }),
  api: ({ get, set, options, subscribe, onDestroy }) => {
    let fallbackQueue: ToastQueue<unknown> | undefined;
    const toaster = (): ToastQueue<unknown> =>
      options().toaster ?? (fallbackQueue ??= createToastQueue<unknown>());
    const close = (id: string, reason: ToastDismissReason, event?: Event): boolean =>
      closeQueuedToast(toaster(), id, reason, event);
    const timers = createToastTimers((id) => close(id, "timeout"));
    // Which update of each toast was announced, and toasts waiting to be.
    const announced = new Map<string, number>();
    const toAnnounce = new Set<string>();
    let announceTimer: ReturnType<typeof setTimeout> | undefined;
    let waitingSince: number | undefined;
    const exits = new Map<string, () => void>();
    const heights = new Map<string, number>();
    const held = new Set<string>();
    const buttonToasts = new Map<string, string>();
    const toastEls = new Map<string, HTMLElement>();
    const textEls = { title: new Map<string, HTMLElement>(), description: new Map<string, HTMLElement>() };
    let regionEl: HTMLElement | null = null;
    // Where focus was before it came into the region, to go back to.
    let returnTarget: HTMLElement | null = null;
    let enteredByShortcut = false;

    const updateTimers = (): void => {
      const visible = get().items.filter((item) => !item.leaving);
      timers.update(
        visible.map(({ toast }) => ({
          id: toast.id,
          version: toast.version,
          duration: toast.duration,
          held: held.has(toast.id),
        })),
        new Set(toaster().toasts().map((toast) => toast.id)),
      );
    };

    const refresh = (): void => {
      const { items: previous } = get();
      const queued = toaster().toasts();
      const visible = queued.slice(0, Math.max(0, options().maxVisible));
      const shown = new Set(visible.map((toast) => toast.id));
      // Toasts that were on screen and no longer are animate out where they were.
      const leaving = previous
        .filter((item) => !shown.has(item.toast.id))
        .map((item) => (item.leaving ? item : { ...item, leaving: true }));
      const items = [
        ...visible.map((toast, index) => ({ toast, index, leaving: false })),
        ...leaving,
      ].sort((a, b) => b.toast.order - a.toast.order);
      set({ items });
      updateTimers();
      for (const toast of visible) {
        if (announced.get(toast.id) === toast.version) continue;
        announced.set(toast.id, toast.version);
        toAnnounce.add(toast.id);
      }
      const ids = new Set(queued.map((toast) => toast.id));
      for (const id of Array.from(announced.keys())) {
        if (!ids.has(id)) announced.delete(id);
      }
      if (toAnnounce.size > 0) scheduleAnnouncement();
    };

    // What a screen reader hears for a toast: its title and description as rendered.
    const textFor = (toast: QueuedToast<unknown>): string => {
      const parts = [textEls.title.get(toast.id), textEls.description.get(toast.id)].filter(
        (el): el is HTMLElement => el !== undefined && el.isConnected && !el.hidden,
      );
      if (parts.length > 0) {
        return sentences(parts.map((el) => (el.textContent ?? "").trim()).filter(Boolean));
      }
      const root = toastEls.get(toast.id);
      if (root !== undefined) return (root.textContent ?? "").trim();
      return sentences(
        [toast.title, toast.description].filter((text): text is string => typeof text === "string"),
      );
    };

    // Toasts that arrive close together are read together: each waits a
    // little for the next, up to a limit.
    const scheduleAnnouncement = (): void => {
      const now = Date.now();
      waitingSince ??= now;
      clearTimeout(announceTimer);
      announceTimer = setTimeout(flushAnnouncements, Math.max(0, Math.min(100, waitingSince + 400 - now)));
    };

    const flushAnnouncements = (): void => {
      announceTimer = undefined;
      waitingSince = undefined;
      const texts = { polite: [] as string[], assertive: [] as string[] };
      for (const item of get().items) {
        if (item.leaving || !toAnnounce.has(item.toast.id)) continue;
        const text = textFor(item.toast);
        if (text) texts[item.toast.priority].push(text);
      }
      toAnnounce.clear();
      const doc = regionEl?.ownerDocument;
      for (const priority of ["assertive", "polite"] as const) {
        if (texts[priority].length > 0) {
          announce(sentences(texts[priority]), { priority, ...(doc ? { doc } : {}) });
        }
      }
    };

    const dropButtons = (toastId: string): void => {
      const keys = [...buttonToasts].filter(([, id]) => id === toastId).map(([key]) => key);
      if (keys.length === 0) return;
      const buttons = { ...get().buttons };
      for (const key of keys) {
        delete buttons[key];
        buttonToasts.delete(key);
      }
      set({ buttons });
    };

    const finish = (toastId: string): void => {
      exits.delete(toastId);
      const { items } = get();
      if (items.some((item) => item.leaving && item.toast.id === toastId)) {
        set({ items: items.filter((item) => !(item.leaving && item.toast.id === toastId)) });
      }
      if (findItem(get().items, toastId) === undefined) {
        dropButtons(toastId);
        heights.delete(toastId);
      }
    };

    // Focus never falls to the page when the focused toast closes.
    const moveFocusFrom = (closing: HTMLElement): void => {
      const { items } = get();
      const open = items
        .map((item) => ({ item, el: toastEls.get(item.toast.id) }))
        .filter(({ item, el }) => el !== undefined && (el === closing || !item.leaving))
        .map(({ el }) => el!);
      const fallback = returnTarget?.isConnected ? returnTarget : undefined;
      focusAfterClose(open, closing, fallback)?.focus({ preventScroll: true });
    };

    const layout = (): void => {
      const region = regionEl;
      if (region === null) return;
      const { items } = get();
      const stack = stackLayout(
        items.map((item) => ({ id: item.toast.id, index: item.index, leaving: item.leaving })),
        heights,
      );
      // Kept until a new front toast is measured, so the toasts behind it don't collapse for a frame.
      if (stack.front !== undefined) writeHeight(region, "--toast-front-height", stack.front);
      writeHeight(region, "--toast-stack-height", stack.total);
      region.style.setProperty("--toast-count", String(stack.layout.size));
      for (const [id, place] of stack.layout) {
        const el = toastEls.get(id);
        if (el === undefined) continue;
        el.style.setProperty("--toast-index", String(place.index));
        writeHeight(el, "--toast-offset", place.offset);
        const height = heights.get(id);
        if (height !== undefined) writeHeight(el, "--toast-height", height);
      }
    };

    // Starts and cancels exit animations as toasts leave and come back.
    const syncPresence = (): void => {
      for (const item of get().items) {
        const id = item.toast.id;
        const running = exits.get(id);
        if (!item.leaving) {
          if (running !== undefined) {
            running();
            exits.delete(id);
          }
          continue;
        }
        if (running !== undefined) continue;
        const el = toastEls.get(id);
        if (el === undefined || !el.isConnected) {
          exits.set(id, () => {});
          queueMicrotask(() => finish(id));
          continue;
        }
        if (el.contains(activeElement(el.ownerDocument))) moveFocusFrom(el);
        exits.set(id, whenSettled(el, () => finish(id)));
      }
      layout();
    };

    const setButton = (key: string, toastId: string, next: ToastButtonState | undefined): void => {
      const buttons = { ...get().buttons };
      if (next !== undefined) {
        buttons[key] = next;
        buttonToasts.set(key, toastId);
      } else {
        delete buttons[key];
        buttonToasts.delete(key);
      }
      set({ buttons });
    };

    const setHeld = (toastId: string, pending: boolean): void => {
      if (pending) held.add(toastId);
      else held.delete(toastId);
      updateTimers();
    };

    const returnFocus = (): void => {
      enteredByShortcut = false;
      if (returnTarget?.isConnected) returnTarget.focus({ preventScroll: true });
    };

    const focus = (): boolean => {
      const region = regionEl;
      if (region === null) return false;
      const active = activeElement(region.ownerDocument);
      if (active !== null && region.contains(active)) {
        returnFocus();
        return true;
      }
      const first = get().items.find((item) => !item.leaving && toastEls.has(item.toast.id));
      if (first === undefined) return false;
      returnTarget = active instanceof HTMLElement ? active : null;
      enteredByShortcut = true;
      toastEls.get(first.toast.id)!.focus({ preventScroll: true });
      return true;
    };

    const pause = (reason: ToastPauseReason): void => timers.pause(reason);
    const resume = (reason: ToastPauseReason): void => timers.resume(reason);

    // The region follows its queue only while it's on the page, from the
    // region element's binding, so an instance created and dropped unmounted
    // never runs timers.
    let connections = 0;
    let disconnect = (): void => {};
    timers.pause("detached");
    const connect = (): (() => void) => {
      if (connections++ === 0) {
        let followed = toaster();
        let unfollow = followed.subscribe(refresh);
        let maxVisible = options().maxVisible;
        const offState = subscribe(() => {
          const next = toaster();
          if (next !== followed || options().maxVisible !== maxVisible) {
            if (next !== followed) {
              unfollow();
              followed = next;
              unfollow = followed.subscribe(refresh);
            }
            maxVisible = options().maxVisible;
            refresh();
          }
          syncPresence();
        });
        disconnect = () => {
          unfollow();
          offState();
        };
        refresh();
        resume("detached");
      }
      let connected = true;
      return () => {
        if (!connected) return;
        connected = false;
        if (--connections > 0) return;
        disconnect();
        pause("detached");
      };
    };

    const startSwipe = (el: HTMLElement, toastId: string, down: PointerEvent): void => {
      const toast = findItem(get().items, toastId)?.toast;
      if (down.button !== 0 || !down.isPrimary || toast === undefined || toast.dismissible === false) return;
      const target = down.target as Element | null;
      if (target?.closest("input, textarea, select, button, a[href], [contenteditable]:not([contenteditable='false'])")) {
        return;
      }
      // A mouse drag that starts on selectable text selects it.
      if (down.pointerType === "mouse" && pressedText(down)) return;
      const { side, align } = options();
      const rtl = (el.ownerDocument.defaultView ?? window).getComputedStyle(el).direction === "rtl";
      trackSwipe(el, down, swipeDirections(side, align, rtl), {
        onStart: () => {
          el.ownerDocument.getSelection()?.removeAllRanges();
          el.setAttribute("data-swiping", "");
          pause("swipe");
        },
        onMove: ({ x, y }) => {
          el.style.setProperty("--toast-swipe-x", `${String(x)}px`);
          el.style.setProperty("--toast-swipe-y", `${String(y)}px`);
        },
        onEnd: (direction, event) => {
          el.removeAttribute("data-swiping");
          resume("swipe");
          if (direction !== null && close(toastId, "swipe", event)) {
            el.setAttribute("data-swipe-direction", direction);
            return;
          }
          el.style.removeProperty("--toast-swipe-x");
          el.style.removeProperty("--toast-swipe-y");
        },
      });
    };

    const api: ToastRegionApi = {
      focus,
      pause,
      resume,
      dismiss(id) {
        close(id, "imperative");
      },
      press(key, toastId, handler, dismiss, reason, event) {
        if (get().buttons[key]?.pending === true) return;
        const done = (): void => {
          if (get().buttons[key] !== undefined) setButton(key, toastId, undefined);
          if (dismiss) close(toastId, reason, event);
        };
        const failed = (error: unknown): void => {
          setButton(key, toastId, { pending: false, error });
        };
        let result: unknown;
        try {
          result = handler?.(event);
        } catch (error) {
          failed(error);
          return;
        }
        if (result !== null && typeof result === "object" && typeof (result as PromiseLike<unknown>).then === "function") {
          setButton(key, toastId, { pending: true });
          setHeld(toastId, true);
          (result as PromiseLike<unknown>).then(
            () => {
              setHeld(toastId, false);
              done();
            },
            (error: unknown) => {
              setHeld(toastId, false);
              failed(error);
            },
          );
          return;
        }
        done();
      },
      toaster,
    };

    internals.set(api, {
      bindRegion(el) {
        regionEl = el;
        const doc = el.ownerDocument;
        // The live regions exist before the first toast, so it's read.
        prepareAnnouncements(doc);
        addToastStyles(doc);
        const cleanups = [
          connect(),
          // The top layer, so it shows above modal dialogs too.
          promoteTopLayer(el),
          bindPersistentLayer(el),
          watchAttention(el, {
            hover: (hovered) => {
              set({ hovered });
              if (hovered) pause("item-hover");
              else resume("item-hover");
            },
            focus: (focused, from) => {
              if (focused && !get().focused && from !== undefined) returnTarget = from;
              if (!focused) enteredByShortcut = false;
              set({ focused });
              if (focused) pause("focus-in");
              else resume("focus-in");
            },
            away: (reason, away) => (away ? pause(reason) : resume(reason)),
          }),
        ];
        const onKey = (event: KeyboardEvent): void => {
          const shortcut = options().shortcut;
          if (!shortcut || event.defaultPrevented || !hasToasts(get().items)) return;
          if (!matchesToastShortcut(event, shortcut)) return;
          const target = event.target as Element | null;
          // A function key, like F6, types nothing, so it works from text fields too.
          const typing = target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])");
          if (typing && !/^F\d+$/iu.test(shortcut)) return;
          if (focus()) event.preventDefault();
        };
        doc.addEventListener("keydown", onKey);
        cleanups.push(() => doc.removeEventListener("keydown", onKey));
        layout();
        return () => {
          for (const cleanup of cleanups) cleanup();
          for (const reason of ATTENTION_REASONS) resume(reason);
          if (regionEl === el) regionEl = null;
          set({ hovered: false, focused: false });
        };
      },
      bindToast(el, toastId) {
        toastEls.set(toastId, el);
        const item = findItem(get().items, toastId);
        const cleanups: (() => void)[] = [item?.leaving === true ? () => {} : beginEnter(el)];
        let bound = true;
        let box: string | undefined;
        let waiting = false;
        const measure = (): void => {
          const current = findItem(get().items, toastId);
          if (!bound || waiting || current === undefined || current.leaving || !el.isConnected) return;
          // Measuring sets the height to auto for a moment, which would cut a height transition short.
          const resizing = el
            .getAnimations()
            .filter(
              (animation) =>
                "transitionProperty" in animation &&
                (animation as Animation & { transitionProperty: string }).transitionProperty === "height",
            );
          if (resizing.length > 0) {
            waiting = true;
            void Promise.allSettled(resizing.map((animation) => animation.finished)).then(() => {
              waiting = false;
              measure();
            });
            return;
          }
          const height = naturalHeight(el);
          if (heights.get(toastId) === height) return;
          heights.set(toastId, height);
          layout();
        };
        // The toast's own box and its children's sizes tell when the content reflows.
        const resizes =
          typeof ResizeObserver === "undefined"
            ? undefined
            : new ResizeObserver((entries) => {
                let changed = false;
                for (const entry of entries) {
                  if (entry.target !== el) {
                    changed = true;
                  } else {
                    const border = entry.borderBoxSize?.[0];
                    const next = `${String(border?.inlineSize)} ${String(
                      (border?.blockSize ?? 0) - (entry.contentBoxSize?.[0]?.blockSize ?? 0),
                    )}`;
                    if (next !== box) changed = true;
                    box = next;
                  }
                }
                if (changed) measure();
              });
        const observeChildren = (): void => {
          for (const child of Array.from(el.children)) resizes?.observe(child, { box: "border-box" });
        };
        // Content changes, and classes on the toast. The stack's own attributes and variables on it aren't.
        const mutations = new MutationObserver((records) => {
          if (!records.some((record) => record.type !== "attributes" || record.target === el)) return;
          observeChildren();
          measure();
        });
        resizes?.observe(el);
        observeChildren();
        mutations.observe(el, { subtree: true, childList: true, characterData: true, attributeFilter: ["class"] });
        measure();
        const onDown = (event: PointerEvent): void => startSwipe(el, toastId, event);
        el.addEventListener("pointerdown", onDown);
        cleanups.push(() => {
          bound = false;
          resizes?.disconnect();
          mutations.disconnect();
          el.removeEventListener("pointerdown", onDown);
          if (toastEls.get(toastId) === el) toastEls.delete(toastId);
        });
        layout();
        return () => {
          for (const cleanup of cleanups) cleanup();
        };
      },
      bindText(el, toastId, slot) {
        textEls[slot].set(toastId, el);
        const mark = (present: boolean): void => {
          const current = get().labelled[toastId] ?? {};
          if ((current[slot] === true) === present) return;
          set({ labelled: { ...get().labelled, [toastId]: { ...current, [slot]: present } } });
        };
        mark(true);
        return () => {
          if (textEls[slot].get(toastId) === el) textEls[slot].delete(toastId);
          // A remount binds the same part again before this runs.
          queueMicrotask(() => {
            if (!textEls[slot].has(toastId)) mark(false);
          });
        };
      },
      regionKeydown(event) {
        // Leaving the stack by Tab after the shortcut brought focus in goes back where it was.
        const region = regionEl;
        if (event.key !== "Tab" || !enteredByShortcut || region === null) return;
        const stops = tabOrder(region);
        const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
        if (event.target !== edge || !returnTarget?.isConnected) return;
        event.preventDefault();
        returnFocus();
      },
      toastKeydown(event, toastId) {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        const toast = toaster().toasts().find((item) => item.id === toastId);
        if (toast === undefined || toast.dismissible === false) return;
        // Handled here, so a modal dialog beneath stays open.
        event.preventDefault();
        event.stopPropagation();
        close(toastId, "escape-key", event);
      },
    });

    onDestroy(() => {
      disconnect();
      timers.destroy();
      clearTimeout(announceTimer);
      for (const stop of exits.values()) stop();
    });

    return api;
  },
  slots: (state, options) => {
    const expanded = isExpanded(state, options);
    const open = hasToasts(state.items);
    const textId = (key: string, slot: string): string => `${options.idSeed}-${key}-${slot}`;
    const text = (slot: "title" | "description") => ({
      tag: "div",
      attrs: (_state: ToastRegionState, _options: ToastRegionOptions, address: { scope?: string }): Record<string, AttrValue> => ({
        id: textId(toastIdOfScope(address.scope), slot),
        "data-slot": `toast-${slot}`,
        "data-part": slot,
      }),
      bind: (el: HTMLElement, ctx: { api: ToastRegionApi; address: () => { scope?: string } }) =>
        internalsOf(ctx.api).bindText(el, toastIdOfScope(ctx.address().scope), slot),
    });
    const button = (slot: "action" | "close") => ({
      tag: "button",
      attrs: (_state: ToastRegionState, _options: ToastRegionOptions, address: { scope?: string }): Record<string, AttrValue> => {
        const pending = state.buttons[address.scope ?? ""]?.pending === true;
        return {
          "data-slot": `toast-${slot}`,
          "data-part": slot,
          "data-pending": pending ? "" : undefined,
          "aria-busy": pending ? "true" : undefined,
          // Presses do nothing while it's pending. Not the native attribute, which would drop focus.
          "aria-disabled": pending ? "true" : undefined,
        };
      },
      state: (_state: ToastRegionState, _options: ToastRegionOptions, address: { scope?: string }) => ({
        pending: state.buttons[address.scope ?? ""]?.pending === true,
        error: state.buttons[address.scope ?? ""]?.error,
      }),
    });
    return {
      root: {
        tag: "section",
        portal: true,
        state: () => ({
          side: options.side,
          align: options.align,
          expanded,
          toasts: state.items,
          items: state.items,
        }),
        attrs: (): Record<string, AttrValue> => ({
          // A landmark only while there's something in it.
          role: open ? "region" : undefined,
          "aria-label": open ? options.label || "Notifications" : undefined,
          "aria-keyshortcuts": open && options.shortcut ? ariaKeyshortcuts(options.shortcut) : undefined,
          "data-slot": "toast-region",
          "data-side": options.side,
          "data-align": options.align,
          "data-expanded": expanded ? "" : undefined,
        }),
        on: (_state, _options, ctx) => ({
          keydown: (event) => internalsOf(ctx.api).regionKeydown(event as KeyboardEvent),
        }),
        bind: (el, ctx) => internalsOf(ctx.api).bindRegion(el),
      },
      list: {
        tag: "ol",
        attrs: (): Record<string, AttrValue> => ({ "data-slot": "toast-list" }),
      },
      toast: {
        tag: "li",
        when: (_state, _options, address) => findItem(state.items, address.scope ?? "") !== undefined,
        state: (_state, _options, address) => {
          const item = findItem(state.items, address.scope ?? "");
          return {
            type: item?.toast.type ?? "default",
            index: item?.index ?? 0,
            front: item !== undefined && item.index === 0,
            expanded,
            leaving: item === undefined || item.leaving,
          };
        },
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const id = address.scope ?? "";
          const item = findItem(state.items, id);
          if (item === undefined) return {};
          const labelled = state.labelled[id];
          return {
            tabindex: "0",
            "data-slot": "toast",
            "data-type": item.toast.type,
            "data-status": item.toast.type,
            // A closing toast keeps it, so it leaves from where it was.
            "data-front": item.index === 0 ? "" : undefined,
            "data-expanded": expanded ? "" : undefined,
            [ENDING_STYLE_ATTRIBUTE]: item.leaving ? "" : undefined,
            "aria-labelledby": labelled?.title === true ? textId(id, "title") : undefined,
            "aria-describedby": labelled?.description === true ? textId(id, "description") : undefined,
            // Swipes are the toast's, not the page's.
            style: item.toast.dismissible === false ? undefined : "touch-action: none",
          };
        },
        on: (_state, _options, ctx, address) => ({
          keydown: (event) => internalsOf(ctx.api).toastKeydown(event as KeyboardEvent, address.scope ?? ""),
        }),
        bind: (el, ctx) => internalsOf(ctx.api).bindToast(el, ctx.address().scope ?? ""),
      },
      title: text("title"),
      description: text("description"),
      action: button("action"),
      close: button("close"),
    };
  },
  agent: {
    slot: "root",
    actions: { dismiss: { args: { id: "string" } } },
    shown: (state) => hasToasts(state.items),
  },
});

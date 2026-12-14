// Toasts, on the headless kernel: the message list, the dismissal record, the
// timers and every part's contract, with no element of its own.
//
// Three decisions are the component's contract rather than its implementation:
//
// 1. The accessibility announcement is the message's live-region role, never
//    platform's `announce`. Using both would speak every toast twice. Errors use
//    `role=alert` (assertive), everything else `role=status` (polite).
// 2. Dismissal is local knowledge, then reported, and its removal is deferred.
//    The host owns the `messages` list, so the primitive cannot delete from it:
//    it records the id in a dismissed set, snapshots the message for the exit and
//    calls `onDismiss(id)`. The node leaves when the adapter reports the exit
//    settled (`api.settle(id)`); a message the host removes without dismissing
//    never played an exit, so its record is pruned in `sync` and the same id can
//    be shown again later.
// 3. Time is an input. Each message's `duration` is read as data and the timer
//    is handed to the injected `schedule` option; the primitive never touches a
//    clock, and a test can fire a timer without waiting.
//
// The one thing a DOM-free kernel cannot do is start the timers on its own.
// `api.reconcile()` does it, as a method the adapter calls after every commit
// (and a test calls directly). It is idempotent — it only schedules what has no timer
// yet — so an extra call costs nothing.
//
// Pause-on-hover is the same story: the region's `pointerenter`/`pointerleave`
// and `focusin`/`focusout` listeners call the api, which banks each running
// timer's remaining time and restarts it with that remainder. The `now` option is
// the clock that math reads, so a test can move time by hand.
//
// The whole surface is parts, including the ones the convenience `Toast` wrapper
// fills in: a message set (the repeated unit) plus title, icon, description,
// footer, actions, action, the timer ring and its fill, progress and its fill,
// and close. `part(name, { index })` addresses one message's set.
//
// @stable

import { definePrimitive } from "../primitive";
import type { AttrValue, Description } from "../description";
import { ENDING_STYLE_ATTRIBUTE } from "@bevelo/runtime";
import {
  bindToastItem,
  bindToastRegion,
  isMovementWithinToastRegion,
} from "../bindings/toast-behavior";
import type {
  ToastMessage,
  ToastPosition,
  ToastSchedule,
  ToastScheduleHandle,
  ToastStatus,
} from "./toast-logic";

export type { ToastMessage, ToastPosition, ToastSchedule, ToastStatus };
export { createToaster } from "./toast-logic";
export type { ToastInput, Toaster, ToasterItem, ToasterOptions, ToasterStatus } from "./toast-logic";

/** One message as the parts address it: live or closing, and where it sits. */
export interface PrimitiveToastItem {
  readonly id: string;
  readonly message: ToastMessage;
  readonly status: ToastStatus;
  /** "open" while it is in the host's list, "closed" while its exit plays. */
  readonly phase: "open" | "closed";
  /** The first live message is the front of the stack. */
  readonly front: boolean;
}

export type PrimitiveToastState = {
  /** Ids that left early: they are not rendered as live messages again. */
  dismissed: ReadonlySet<string>;
  /** Messages whose exit is still playing, snapshotted against the host's list. */
  exiting: ReadonlyMap<string, ToastMessage>;
  /** The stack is expanded while the pointer or focus is inside it. */
  expanded: boolean;
};

export type PrimitiveToastApi = {
  /** Removes a message and reports it, exactly like its close button. */
  dismiss(id: string): void;
  /** Drops a closing message once its exit settles. The adapter reports it. */
  settle(id: string): void;
  /** The pointer entered the region: timers hold and the stack expands. */
  pointerEnter(): void;
  pointerLeave(): void;
  focusEnter(): void;
  /** `staysInside` is whether focus moved to another node in the region. */
  focusLeave(staysInside: boolean): void;
  /** Starts any timer the message list is owed; idempotent. */
  reconcile(): void;
  /** Cancels every timer. The adapter calls it when it unmounts. */
  cancel(): void;
};

/** The one promise both a function handle and an object handle satisfy. */
function cancelHandle(handle: ToastScheduleHandle): void {
  if (typeof handle === "function") {
    handle();
    return;
  }
  handle?.cancel?.();
}

/** The messages on screen, live first and closing after, in host order. */
export function toastItems(
  state: PrimitiveToastState,
  messages: readonly ToastMessage[],
): PrimitiveToastItem[] {
  const items: PrimitiveToastItem[] = [];
  const shown = new Set<string>();
  let live = 0;
  for (const message of messages) {
    if (state.dismissed.has(message.id)) {
      continue;
    }
    shown.add(message.id);
    items.push({
      id: message.id,
      message,
      status: message.status ?? "info",
      phase: "open",
      front: live === 0,
    });
    live += 1;
  }
  // Closing messages follow the live ones: they are leaving, so they are never
  // the front, and they stay until their exit settles.
  for (const message of state.exiting.values()) {
    if (shown.has(message.id)) {
      continue;
    }
    items.push({
      id: message.id,
      message,
      status: message.status ?? "info",
      phase: "closed",
      front: false,
    });
  }
  return items;
}

/** The item a part address names. No index means the first, so a bare part
 * name resolves to the first message's element. */
function itemAt(
  state: PrimitiveToastState,
  messages: readonly ToastMessage[],
  address: { readonly index?: number | undefined },
): PrimitiveToastItem | undefined {
  return toastItems(state, messages)[address.index ?? 0];
}

/** The percentage a 0..1 progress is written as. */
function progressPercentOf(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100);
}

/** Whether an item renders a footer row at all. */
function hasFooter(item: PrimitiveToastItem): boolean {
  return (
    (item.message.action !== undefined && item.message.action.label !== "") ||
    item.message.progress !== undefined
  );
}

/** The status glyph: a 16px stroke icon, decorative — the live region's text is
 * the announcement, so the mark is hidden from the tree. */
export function toastStatusGlyph(status: ToastStatus): Description {
  const svg: Description = {
    tag: "svg",
    attrs: {
      viewBox: "0 0 16 16",
      width: "16",
      height: "16",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      focusable: "false",
    },
    children: [],
  };
  const path = (d: string): Description => ({ tag: "path", attrs: { d } });
  const dot = (cx: number, cy: number, r: number): Description => ({
    tag: "circle",
    attrs: { cx: String(cx), cy: String(cy), r: String(r), fill: "currentColor", stroke: "none" },
  });
  switch (status) {
    case "success":
      svg.children = [path("M3.5 8.5l3 3 6-7")];
      break;
    case "warning":
      svg.children = [path("M8 3L14.5 13.5h-13z"), path("M8 6.8v3"), dot(8, 11.7, 0.7)];
      break;
    case "error":
      svg.children = [
        { tag: "circle", attrs: { cx: "8", cy: "8", r: "6" } },
        path("M6 6l4 4M10 6l-4 4"),
      ];
      break;
    default:
      svg.children = [
        { tag: "circle", attrs: { cx: "8", cy: "8", r: "6" } },
        path("M8 7.4v3.4"),
        dot(8, 5, 0.7),
      ];
  }
  return svg;
}

export type PrimitiveToastOptions = {
  /** The host's messages, in render order. */
  messages: readonly ToastMessage[];
  /** Accessible name of the region. */
  label: string;
  /** Accessible name of every close button. */
  dismissLabel: string;
  /** Where the region is anchored; a styling and stacking decision. */
  position: ToastPosition;
  /** Reports a removal; the host owns the list that follows. */
  onDismiss?: (id: string) => void;
  /** Reports an action-button press; the host decides what it does. */
  onAction?: (id: string) => void;
  /** Timer injection; defaults to a setTimeout wrapper. */
  schedule?: ToastSchedule;
  /** The clock remaining-time math reads. Defaults to Date.now. */
  now?: () => number;
  /** Adapter-owned probe reporting whether a pointer/focus movement stays inside the region. */
  movementWithinRegion?: (input: unknown) => boolean;
};

export const toastPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveToastOptions,
  PrimitiveToastState,
  PrimitiveToastApi
>({
  name: "toast",
  defaults: {
    messages: [],
    label: "Notifications",
    dismissLabel: "Dismiss",
    position: "bottom-right",
    movementWithinRegion: isMovementWithinToastRegion,
  },
  options: {
    messages: "value",
    label: "string",
    dismissLabel: "string",
    position: "string",
    onDismiss: "callback",
    onAction: "callback",
    schedule: "value",
    now: "callback",
    movementWithinRegion: "callback",
  },
  state: () => ({
    dismissed: new Set<string>(),
    exiting: new Map<string, ToastMessage>(),
    expanded: false,
  }),
  sync: (options, state) => {
    // A message the host removed from props is forgotten, so the same id can be
    // shown again later. Only a change is written; returning a fresh Set every
    // update would notify forever.
    const ids = new Set((options.messages ?? []).map((message) => message.id));
    let obsolete = false;
    for (const id of state.dismissed) {
      if (!ids.has(id)) {
        obsolete = true;
        break;
      }
    }
    if (!obsolete) {
      return undefined;
    }
    return { dismissed: new Set([...state.dismissed].filter((id) => ids.has(id))) };
  },
  api: ({ get, set, options, emit }) => {
    // A running auto-dismiss keeps its deadline, not just its handle, so a hover
    // pause can bank the remainder instead of restarting the count.
    const timers = new Map<string, { handle: ToastScheduleHandle; endsAt: number }>();
    const paused = new Map<string, number>();
    let pointerInside = false;
    let focusInside = false;
    let timersPaused = false;

    const now = (): number => options().now?.() ?? Date.now();

    const schedule: ToastSchedule = (run, delayMs) => {
      const provided = options().schedule;
      if (provided !== undefined) {
        return provided(run, delayMs);
      }
      const timer = setTimeout(run, delayMs);
      return { cancel: () => clearTimeout(timer) };
    };

    const dismiss = (id: string): void => {
      const current = get().dismissed;
      if (current.has(id)) {
        return;
      }
      // The closing node keeps a snapshot of the message, because the host is
      // expected to drop it from its own list in onDismiss.
      const message = (options().messages ?? []).find((entry) => entry.id === id);
      const nextDismissed = new Set(current);
      nextDismissed.add(id);
      const nextExiting = new Map(get().exiting);
      if (message !== undefined) {
        nextExiting.set(id, message);
      }
      set({ dismissed: nextDismissed, exiting: nextExiting });
      const timer = timers.get(id);
      if (timer !== undefined) {
        cancelHandle(timer.handle);
        timers.delete(id);
      }
      paused.delete(id);
      emit("onDismiss", id);
    };

    /** Park every running timer at its banked remainder. */
    const pauseTimers = (): void => {
      if (timersPaused) {
        return;
      }
      timersPaused = true;
      for (const [id, entry] of Array.from(timers)) {
        cancelHandle(entry.handle);
        timers.delete(id);
        paused.set(id, Math.max(0, entry.endsAt - now()));
      }
    };

    /** Restart every parked timer with the time it had left. */
    const resumeTimers = (): void => {
      if (!timersPaused) {
        return;
      }
      timersPaused = false;
      for (const [id, remaining] of Array.from(paused)) {
        paused.delete(id);
        timers.set(id, {
          endsAt: now() + remaining,
          handle: schedule(() => {
            timers.delete(id);
            dismiss(id);
          }, remaining),
        });
      }
    };

    const syncTimers = (): void => {
      if (pointerInside || focusInside) {
        pauseTimers();
        return;
      }
      resumeTimers();
    };

    const setExpanded = (): void => {
      const expanded = pointerInside || focusInside;
      if (expanded !== get().expanded) {
        set({ expanded });
      }
    };

    return {
      dismiss,
      settle(id) {
        const current = get().exiting;
        if (!current.has(id)) {
          return;
        }
        const next = new Map(current);
        next.delete(id);
        set({ exiting: next });
      },
      pointerEnter() {
        pointerInside = true;
        setExpanded();
        syncTimers();
      },
      pointerLeave() {
        pointerInside = false;
        setExpanded();
        syncTimers();
      },
      focusEnter() {
        focusInside = true;
        setExpanded();
        syncTimers();
      },
      focusLeave(staysInside) {
        focusInside = staysInside;
        setExpanded();
        syncTimers();
      },
      reconcile() {
        const current = options();
        const gone = get().dismissed;
        const live = new Set<string>();
        for (const message of current.messages ?? []) {
          if (gone.has(message.id)) {
            continue;
          }
          live.add(message.id);
          if (timers.has(message.id) || paused.has(message.id)) {
            continue;
          }
          const duration = message.duration;
          if (duration === undefined || !(duration > 0)) {
            continue;
          }
          const id = message.id;
          timers.set(id, {
            endsAt: now() + duration,
            handle: schedule(() => {
              timers.delete(id);
              dismiss(id);
            }, duration),
          });
        }
        for (const [id, entry] of Array.from(timers)) {
          if (!live.has(id)) {
            cancelHandle(entry.handle);
            timers.delete(id);
          }
        }
        for (const id of Array.from(paused.keys())) {
          if (!live.has(id)) {
            paused.delete(id);
          }
        }
        syncTimers();
      },
      cancel() {
        for (const entry of timers.values()) {
          cancelHandle(entry.handle);
        }
        timers.clear();
        paused.clear();
        timersPaused = false;
      },
    };
  },
  slots: (state, options) => {
    const messages = options.messages ?? [];
    const expanded = state.expanded;
    const label = options.label === "" ? "Notifications" : options.label;
    const dismissLabel = options.dismissLabel === "" ? "Dismiss" : options.dismissLabel;

    const part = (
      address: { readonly index?: number | undefined },
      extra: (item: PrimitiveToastItem) => boolean = () => true,
    ): PrimitiveToastItem | undefined => {
      const item = itemAt(state, messages, address);
      return item === undefined || !extra(item) ? undefined : item;
    };

    return {
      // The live region is the root and keeps no data-part marker: its role and
      // its name are the whole contract.
      root: {
        tag: "div",
        role: "region",
        portal: true,
        state: () => ({
          items: toastItems(state, messages),
          expanded,
          label,
          position: options.position ?? "bottom-right",
          state: expanded ? "expanded" : "idle",
        }),
        attrs: (): Record<string, AttrValue> => ({
          role: "region",
          "data-slot": "toast-region",
          "aria-label": label,
          "data-position": options.position ?? "bottom-right",
          "data-expanded": expanded ? "" : undefined,
        }),
        on: (_state, currentOptions, ctx) => ({
          // `pointerover`/`pointerout`, not `pointerenter`/`pointerleave`: a
          // React adapter delivers the bubbling pair (its onPointerEnter is
          // synthesised from pointerover), and the related-target check below
          // is the same containment rule `focusout` uses.
          pointerover: () => {
            ctx.api.pointerEnter();
          },
          pointerout: (event) => {
            if (currentOptions.movementWithinRegion?.(event) === true) {
              return;
            }
            ctx.api.pointerLeave();
          },
          focusin: () => {
            ctx.api.focusEnter();
          },
          focusout: (event) => {
            // Focus moving between two toasts stays inside; leaving the region
            // collapses the stack again. The adapter owns the node relationship.
            ctx.api.focusLeave(currentOptions.movementWithinRegion?.(event) === true);
          },
        }),
        bind: bindToastRegion,
      },
      toast: {
        tag: "div",
        when: (_state, _options, address) => itemAt(state, messages, address) !== undefined,
        state: (_state, _options, address) => {
          const item = itemAt(state, messages, address);
          return {
            id: item?.id ?? "",
            status: item?.status ?? "info",
            phase: item?.phase ?? "open",
            front: item?.front ?? false,
            expanded,
            message: item?.message,
          };
        },
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const item = itemAt(state, messages, address);
          if (item === undefined) {
            return {};
          }
          const closing = item.phase === "closed";
          return {
            // An exiting toast is out of the a11y tree even while it fades:
            // role stays for the stylesheet, `inert` is what silences it.
            role: item.status === "error" ? "alert" : "status",
            "data-slot": "toast",
            "data-status": item.status,
            "data-id": item.id,
            // The contract's two hooks: the state, and the attribute the
            // stylesheet animates the exit with.
            "data-state": item.phase,
            [ENDING_STYLE_ATTRIBUTE]: closing ? "" : undefined,
            // A boolean, not "": Solid writes `inert` as the live property,
            // and `element.inert = ""` is false.
            inert: closing ? true : undefined,
            "data-front": item.front ? "" : undefined,
            "data-expanded": expanded ? "" : undefined,
            "aria-atomic": "true",
          };
        },
        bind: bindToastItem,
      },
      title: {
        tag: "div",
        when: (_state, _options, address) => part(address) !== undefined,
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "title",
          "data-slot": "toast-title",
        }),
      },
      icon: {
        tag: "span",
        when: (_state, _options, address) => part(address) !== undefined,
        state: (_state, _options, address) => ({ status: part(address)?.status ?? "info" }),
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "icon",
          "aria-hidden": "true",
        }),
      },
      description: {
        tag: "p",
        when: (_state, _options, address) => {
          const item = part(address);
          return item !== undefined && item.message.description !== undefined &&
            item.message.description !== "";
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "description",
          "data-slot": "toast-description",
        }),
      },
      footer: {
        tag: "div",
        when: (_state, _options, address) => {
          const item = part(address);
          return item !== undefined && hasFooter(item);
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "footer",
          "data-slot": "toast-footer",
        }),
      },
      actions: {
        tag: "span",
        when: (_state, _options, address) => {
          const item = part(address);
          return item !== undefined && item.message.action !== undefined &&
            item.message.action.label !== "";
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "actions",
          "data-slot": "toast-actions",
        }),
      },
      "timer-ring": {
        tag: "span",
        when: (_state, _options, address) => {
          const item = part(address);
          const duration = item?.message.duration;
          return item?.message.action !== undefined && duration !== undefined && duration > 0;
        },
        attrs: (): Record<string, AttrValue> => ({
          "data-part": "timer-ring",
          "aria-hidden": "true",
        }),
      },
      "timer-ring-fill": {
        tag: "circle",
        when: (_state, _options, address) => {
          const item = part(address);
          const duration = item?.message.duration;
          return item?.message.action !== undefined && duration !== undefined && duration > 0;
        },
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const item = part(address);
          const duration = item?.message.duration ?? 0;
          return {
            "data-part": "timer-ring-fill",
            style: `animation-duration: ${String(duration)}ms`,
          };
        },
      },
      action: {
        tag: "button",
        when: (_state, _options, address) => {
          const item = part(address);
          return item !== undefined && item.message.action !== undefined &&
            item.message.action.label !== "";
        },
        state: (_state, _options, address) => ({
          label: part(address)?.message.action?.label ?? "",
        }),
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          "data-part": "action",
          "data-slot": "toast-action",
        }),
        on: (_state, _options, ctx, address) => ({
          click: () => {
            const item = itemAt(state, messages, address);
            if (item !== undefined) {
              ctx.emit("onAction", item.id);
            }
          },
        }),
      },
      progress: {
        tag: "span",
        when: (_state, _options, address) => part(address)?.message.progress !== undefined,
        state: (_state, _options, address) => {
          const value = part(address)?.message.progress;
          return { percent: value === undefined ? 0 : progressPercentOf(value) };
        },
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const value = part(address)?.message.progress;
          const percent = value === undefined ? 0 : progressPercentOf(value);
          return {
            "data-part": "progress",
            "data-slot": "toast-progress",
            role: "progressbar",
            "aria-valuemin": "0",
            "aria-valuemax": "100",
            "aria-valuenow": String(percent),
          };
        },
      },
      "progress-fill": {
        tag: "span",
        when: (_state, _options, address) => part(address)?.message.progress !== undefined,
        attrs: (_state, _options, address): Record<string, AttrValue> => {
          const value = part(address)?.message.progress;
          const percent = value === undefined ? 0 : progressPercentOf(value);
          return {
            "data-part": "progress-fill",
            style: `inline-size: ${String(percent)}%`,
          };
        },
      },
      close: {
        tag: "button",
        when: (_state, _options, address) => part(address) !== undefined,
        attrs: (): Record<string, AttrValue> => ({
          type: "button",
          // An empty override would leave the control unnamed; the default word
          // is a better fallback than no name at all.
          "aria-label": dismissLabel,
          "data-part": "close",
          "data-slot": "toast-close",
        }),
        on: (_state, _options, ctx, address) => ({
          click: () => {
            const item = itemAt(state, messages, address);
            if (item !== undefined) {
              ctx.api.dismiss(item.id);
            }
          },
        }),
      },
    };
  },
  agent: {
    actions: {
      dismiss: { args: { id: "string" } },
    },
  },
});

export {
  hasToasts,
  toastIdOfScope,
  toastRegionPrimitive,
} from "./toast-region";
export type {
  ToastButtonState,
  ToastPauseReason,
  ToastRegionApi,
  ToastRegionItem,
  ToastRegionOptions,
  ToastRegionState,
} from "./toast-region";
export { closeQueuedToast, createToastQueue } from "./toast-queue";
export type {
  QueuedToast,
  QueuedToastAction,
  QueuedToastCancel,
  QueuedToastOptions,
  QueuedToastType,
  ToastDismissDetails,
  ToastDismissReason,
  ToastQueue,
  ToastQueueOptions,
} from "./toast-queue";

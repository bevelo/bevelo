// The pure logic of the `toast` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

import type { Child, Description } from "../description";

// Toasts: a host-owned list of transient messages, announced by their own live
// region and removed on a timer the host supplies.
//
// Three decisions shape the rest:
//
// 1. The accessibility announcement is the message's live-region role, never
//    platform's `announce`. Using both would speak every toast twice: the
//    role=status/alert node is itself a polite/assertive live region, and
//    platform's separate region writes the same text a task later. Errors use
//    role=alert (assertive), everything else role=status (polite).
// 2. Dismissal is local knowledge, then reported, and its removal is deferred.
//    The host owns the `messages` list, so the component cannot delete from it;
//    it records the id in a dismissed set and calls onDismiss(id) so the host can
//    remove it from its own list. The toast leaves the list at once, but stays in
//    the document as an `[data-ending-style]` node while its exit animation runs
//    (a snapshot of the message, so the host's removal cannot pull the node out
//    from under the animation), and the view drops it when the animation settles.
//    When the id disappears from props the record is pruned, so a re-used id
//    renders again.
// 3. Time is an input. Each message's `duration` is read as data and the timer
//    is handed to the injected `schedule` prop; the component never touches a
//    clock, and a test can fire the timer without waiting. The default schedule
//    is the smallest setTimeout wrapper, and every handle is cancelled when the
//    instance is disposed or the message leaves.
//
// The close button's accessible name is a prop (`dismissLabel`) rather than a
// fixed English word, so a host can translate it like the rest of its copy.
//
// The region is portalled so an ancestor's `overflow: hidden` or stacking
// context cannot clip it.
//
// @stable — follows semver.


/** How a message is announced and styled. */
export type ToastStatus = "info" | "success" | "error" | "warning";

/** Where the region sits. A document-level position, so it lives on the region. */
export type ToastPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

/** One message the host asks the region to show. */
export interface ToastMessage {
  /** Stable identity; dismissals are reported by id. */
  readonly id: string;
  /** The message's main line. */
  readonly title: string;
  /** Supporting line, announced as part of the same live region. */
  readonly description?: string;
  /** Defaults to "info". */
  readonly status?: ToastStatus;
  /** Auto-dismiss after this many ms. Absent or non-positive means "stay" —
      which is also how a notification (someone else's message, handled by a
      person) differs from a toast (feedback on the reader's own action). */
  readonly duration?: number;
  /** An action the message offers, like Undo. Rendered as a button; the press
      is reported through onAction with the message id. */
  readonly action?: { readonly label: string };
  /** Determinate progress, 0 to 1, drawn as a thin bar for work still running.
      Out-of-range values are clamped, not rejected. */
  readonly progress?: number;
}

/** What an injected scheduler returns; either shape can be cancelled. */
export type ToastScheduleHandle = { cancel?(): void } | (() => void) | undefined;

/** The injected scheduler: run the callback after the delay, returning
 * something that cancels it. */
export type ToastSchedule = (run: () => void, delayMs: number) => ToastScheduleHandle;

/** The imperative surface, for a host that dismisses from outside the list. */
export interface ToastApi {
  /** Removes a message and reports it, exactly like its close button. */
  dismiss(id: string): void;
}

/** The one true promise both a function handle and an object handle satisfy. */
function cancelHandle(handle: ToastScheduleHandle): void {
  if (typeof handle === "function") {
    handle();
    return;
  }
  handle?.cancel?.();
}

/** The status glyph: a 16px stroke icon, decorative — the live region's text is
 * the announcement, so the mark is hidden from the tree. */
function statusGlyph(status: ToastStatus): Description {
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

/** The remaining-time ring on an action toast: a circle that depletes over the
 * message's own duration, paused with the dismiss timer while the region is
 * hovered or focused (the stylesheet keys the pause off data-expanded). */
function timerRing(duration: number): Description {
  return {
    tag: "span",
    attrs: { "data-part": "timer-ring", "aria-hidden": "true" },
    children: [
      {
        tag: "svg",
        attrs: { viewBox: "0 0 16 16", width: "16", height: "16", focusable: "false" },
        children: [
          {
            tag: "circle",
            attrs: {
              cx: "8", cy: "8", r: "7",
              fill: "none", stroke: "currentColor", "stroke-width": "2", opacity: "0.25",
            },
          },
          {
            tag: "circle",
            attrs: {
              cx: "8", cy: "8", r: "7",
              fill: "none", stroke: "currentColor", "stroke-width": "2",
              "stroke-linecap": "round", pathLength: "100",
              "data-part": "timer-ring-fill",
              style: "animation-duration: " + String(duration) + "ms",
            },
          },
        ],
      },
    ],
  };
}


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

import { defineComponent, prop } from "../component";
import { atom } from "../signal";
import type { Cleanup } from "../signal";
import { beginEnter, ENDING_STYLE_ATTRIBUTE, whenSettled } from "../platform";
import type { Child, Description } from "../render";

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
  /** Auto-dismiss after this many ms. Absent or non-positive means "stay". */
  readonly duration?: number;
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

export const toast = defineComponent({
  name: "toast",
  props: {
    /** The host's messages, in render order. */
    messages: prop.list<ToastMessage>([]),
    /** Accessible name of the region. */
    label: prop.text("Notifications"),
    /** Accessible name of every close button, one name for the whole region. */
    dismissLabel: prop.text("Dismiss"),
    /** Where the region is anchored; a styling and stacking decision. */
    position: prop.choice(
      ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"] as const,
      "bottom-right",
    ),
    /** Reports a removal; the host owns the list that follows. */
    onDismiss: prop.fn<(id: string) => void>(),
    /** Timer injection; defaults to a setTimeout wrapper. */
    schedule: prop.fn<ToastSchedule>(),
  },
  setup({ props, scope }) {
    // Ids that left early. A set signal, so the view re-renders on dismissal and
    // the timer effect can cancel whatever was still scheduled.
    const dismissed = atom<ReadonlySet<string>>(new Set<string>());
    // The stack expands while the pointer or focus is inside it: the reference
    // reads the same fact through data-expanded on the region and on each toast.
    const expanded = atom(false);
    const timers = new Map<string, ToastScheduleHandle>();
    // Messages whose exit is still playing, snapshotted so the node survives the
    // host removing the message from `messages` the moment onDismiss returns.
    const exiting = atom<ReadonlyMap<string, ToastMessage>>(new Map());
    // DOM-side handles, keyed by message id. Not signals: they schedule work and
    // the view never reads them.
    const exitWatchers = new Map<string, Cleanup>();
    const enterWatchers = new Map<string, Cleanup>();
    const entered = new Set<string>();
    // A ref per item and phase, cached so the renderer's "the ref changed"
    // comparison does not re-run the entry on every patch of the region.
    const itemRefs = new Map<string, (element: Element | null) => void>();

    const stopExit = (id: string): void => {
      exitWatchers.get(id)?.();
      exitWatchers.delete(id);
    };

    /** The exit finished: the view drops the node, which is the only removal
     * path, so a patch never has to explain a node that disappeared. */
    const settle = (id: string): void => {
      stopExit(id);
      // The node is leaving: its cached refs would only be stale if the same id
      // were shown again, and then a fresh ref is what should run the entry.
      itemRefs.delete(`exit:${id}`);
      const current = exiting.peek();
      if (!current.has(id)) {
        return;
      }
      const next = new Map(current);
      next.delete(id);
      exiting.set(next);
    };

    /**
     * The ref a message's element gets.
     *
     * The renderer calls a ref after the patch applied the element's attributes,
     * which is the first moment the ending style (or the starting one) is on the
     * node. That is why the settle watch lives here rather than in `dismiss`:
     * `whenSettled` has to see the attributes it is waiting on.
     */
    const refFor = (id: string, closing: boolean): ((element: Element | null) => void) => {
      const key = `${closing ? "exit" : "enter"}:${id}`;
      const cached = itemRefs.get(key);
      if (cached) {
        return cached;
      }
      const ref = (element: Element | null): void => {
        if (!(element instanceof HTMLElement)) {
          return;
        }
        if (closing) {
          if (!exitWatchers.has(id)) {
            exitWatchers.set(id, whenSettled(element, () => settle(id)));
          }
          return;
        }
        if (entered.has(id)) {
          return;
        }
        entered.add(id);
        enterWatchers.set(id, beginEnter(element));
      };
      itemRefs.set(key, ref);
      return ref;
    };

    const schedule: ToastSchedule = (run, delayMs) => {
      const provided = props.peek().schedule;
      if (provided) {
        return provided(run, delayMs);
      }
      const timer = setTimeout(run, delayMs);
      return { cancel: () => clearTimeout(timer) };
    };

    const dismiss = (id: string): void => {
      const current = dismissed.peek();
      if (current.has(id)) {
        return;
      }
      const next = new Set(current);
      next.add(id);
      dismissed.set(next);
      // The closing node keeps a snapshot of the message, because the host is
      // expected to drop it from its own list in onDismiss.
      const message = props.peek().messages.find((entry) => entry.id === id);
      if (message) {
        const snapshot = new Map(exiting.peek());
        snapshot.set(id, message);
        exiting.set(snapshot);
      }
      // Its entry is over; the element (if it already exists) is now the exit's.
      enterWatchers.get(id)?.();
      enterWatchers.delete(id);
      entered.delete(id);
      itemRefs.delete(`enter:${id}`);
      props.peek().onDismiss?.(id);
    };

    // Reconcile timers after every props/dismissal change: start one per live
    // message with a duration, cancel anything that is no longer live. Running
    // from an effect (not view) keeps the view pure and reads like a
    // subscription to the message list.
    scope.effect(() => {
      const current = props();
      const gone = dismissed();
      const live = new Set<string>();
      for (const message of current.messages) {
        if (gone.has(message.id)) {
          continue;
        }
        live.add(message.id);
        if (timers.has(message.id)) {
          continue;
        }
        const duration = message.duration;
        if (duration === undefined || !(duration > 0)) {
          continue;
        }
        const id = message.id;
        timers.set(
          id,
          schedule(() => {
            timers.delete(id);
            dismiss(id);
          }, duration),
        );
      }
      for (const [id, handle] of [...timers]) {
        if (!live.has(id)) {
          cancelHandle(handle);
          timers.delete(id);
        }
      }
    });

    // A message the host removed from props is forgotten, so the same id can be
    // shown again later. peek, not a read: pruning must not retrigger itself.
    scope.effect(() => {
      const ids = new Set(props().messages.map((message) => message.id));
      const current = dismissed.peek();
      let obsolete = false;
      for (const id of current) {
        if (!ids.has(id)) {
          obsolete = true;
          break;
        }
      }
      if (obsolete) {
        dismissed.set(new Set([...current].filter((id) => ids.has(id))));
      }
      // A message the host removed without dismissing never played an exit, so
      // its entry state and ref are all that is left to forget.
      for (const id of [...entered]) {
        if (ids.has(id)) {
          continue;
        }
        entered.delete(id);
        enterWatchers.get(id)?.();
        enterWatchers.delete(id);
        itemRefs.delete(`enter:${id}`);
      }
    });

    scope.add(() => {
      for (const handle of timers.values()) {
        cancelHandle(handle);
      }
      timers.clear();
      // A pending exit must not call `settle` on a disposed instance.
      for (const stop of [...exitWatchers.values()]) {
        stop();
      }
      exitWatchers.clear();
      for (const stop of [...enterWatchers.values()]) {
        stop();
      }
      enterWatchers.clear();
      entered.clear();
    });

    return {
      api: {
        dismiss,
      } satisfies ToastApi,
      mount(element) {
        // The region is portalled into the layer root, outside whatever the host
        // inserted, so disposal has to remove it or it would outlive the
        // instance.
        return () => {
          element.remove();
        };
      },
      view() {
        const current = props();
        const gone = dismissed();
        const closing = exiting();
        const isExpanded = expanded();
        // Parts: title, description and close, one set per message, because the
        // messages are the repeated unit - two messages mean two titles and two
        // close buttons. The live region is the root and keeps no marker.
        const renderMessage = (message: ToastMessage, phase: "open" | "closed", front: boolean): Description => {
          const status: ToastStatus = message.status ?? "info";
          const content: Child[] = [
            {
              tag: "div",
              attrs: { "data-part": "title", "data-slot": "toast-title" },
              children: [message.title],
            },
          ];
          if (message.description !== undefined && message.description !== "") {
            content.push({
              tag: "p",
              attrs: { "data-part": "description", "data-slot": "toast-description" },
              children: [message.description],
            });
          }
          content.push({
            tag: "button",
            attrs: {
              type: "button",
              // An empty override would leave the control unnamed; the default
              // word is a better fallback than no name at all.
              "aria-label": current.dismissLabel || "Dismiss",
              "data-part": "close",
              "data-slot": "toast-close",
            },
            on: { click: () => dismiss(message.id) },
            children: ["×"],
          });
          const closingNow = phase === "closed";
          return {
            tag: "div",
            key: message.id,
            ref: refFor(message.id, closingNow),
            attrs: {
              // An exiting toast is out of the a11y tree even while it fades:
              // role stays for the stylesheet, `inert` is what silences it.
              role: status === "error" ? "alert" : "status",
              "data-slot": "toast",
              "data-status": status,
              "data-id": message.id,
              // The contract's two hooks: the state, and the attribute the
              // ported stylesheet animates the exit with.
              "data-state": phase,
              [ENDING_STYLE_ATTRIBUTE]: closingNow ? "" : undefined,
              inert: closingNow ? "" : undefined,
              "data-front": front ? "" : undefined,
              "data-expanded": isExpanded ? "" : undefined,
              "aria-atomic": "true",
            },
            children: content,
          };
        };
        const children: Child[] = [];
        let live = 0;
        const shown = new Set<string>();
        for (const message of current.messages) {
          if (gone.has(message.id)) {
            continue;
          }
          shown.add(message.id);
          // The first message still on screen is the front of the stack: the
          // one the stylesheet paints in full, with the ones behind it collapsed.
          const front = live === 0;
          live += 1;
          children.push(renderMessage(message, "open", front));
        }
        // The closing messages follow the live ones: they are leaving, so they
        // are never the front, and they stay until their exit settles.
        for (const message of closing.values()) {
          if (shown.has(message.id)) {
            continue;
          }
          children.push(renderMessage(message, "closed", false));
        }
        return {
          tag: "div",
          portal: true,
          attrs: {
            role: "region",
            "data-slot": "toast-region",
            "aria-label": current.label,
            "data-position": current.position,
            "data-expanded": isExpanded ? "" : undefined,
          },
          on: {
            pointerenter: () => expanded.set(true),
            pointerleave: () => expanded.set(false),
            focusin: () => expanded.set(true),
            focusout: (event) => {
              const region = event.currentTarget;
              const next = (event as FocusEvent).relatedTarget;
              // Focus moving between two toasts stays inside; leaving the
              // region collapses the stack again.
              if (region instanceof Node && next instanceof Node && region.contains(next)) {
                return;
              }
              expanded.set(false);
            },
          },
          children,
        };
      },
    };
  },
});

// Whether to draw a focus ring is a policy, not a CSS rule, because the browser
// only half answers it: a click on a button that then shows a ring looks broken,
// and a keyboard user who cannot see where they are is stuck. The decision is
// "what did the user last do, and what did they focus" — two values — so it is
// computed here and rendered as an attribute or a class.
//
// The rejected alternative is `element.matches(":focus-visible")`: it is a
// question the DOM answers only after the fact, it differs between engines for
// exactly the cases that matter (script focus, a click on a text field), and a
// component that asks it during render reads a value React did not track.

/**
 * The last input that says anything about the user's hands.
 * @experimental
 */
export type InputModality = "keyboard" | "pointer" | "none";

/**
 * How a focus ring is drawn, when a host disagrees with the heuristic:
 * `auto` follows the input, `always` is what a custom widget with no native
 * ring needs, and `never` is for a control that draws its own state instead.
 * @experimental
 */
export type FocusRingPolicy = "auto" | "always" | "never";

/**
 * The modality an event leaves behind.
 * @experimental
 */
export type ModalityEvent = "keydown" | "pointerdown" | "programmatic";

/**
 * The modality after an event.
 *
 * `programmatic` keeps the previous one: a dialog that focuses its first field
 * after Escape must not pretend the pointer did it, and a menu that focuses a
 * row after a click must not pretend a keyboard did. Script focus inherits the
 * user's last real input, which is the behaviour browsers implement for
 * `:focus-visible` and the reason a click-through still draws no ring.
 * @experimental
 */
export function modalityAfter(previous: InputModality, event: ModalityEvent): InputModality {
  if (event === "programmatic") {
    return previous;
  }
  return event === "keydown" ? "keyboard" : "pointer";
}

/**
 * What is being focused, as far as a ring cares.
 * @experimental
 */
export interface FocusRingTarget {
  /**
   * Whether the part takes text, like an input, a textarea or a contenteditable.
   * A text field shows its ring however focus arrived: the ring is what says
   * "your typing goes here", and a click is exactly when that has to be visible.
   */
  readonly textEntry?: boolean;
  /** The host's policy. Defaults to `auto`. */
  readonly policy?: FocusRingPolicy;
}

/**
 * Whether the focused part shows a focus ring.
 *
 * Before any input, the modality is `none`: focus was set from script on mount
 * or by a server-rendered autofocus, and no ring is drawn for a button — the
 * user did not ask for one — while a text field still draws it, because the
 * caret has to be somewhere visible.
 * @experimental
 */
export function showsFocusRing(
  modality: InputModality,
  target: FocusRingTarget = {},
): boolean {
  const policy = target.policy ?? "auto";
  if (policy === "always") {
    return true;
  }
  if (policy === "never") {
    return false;
  }
  if (target.textEntry === true) {
    return true;
  }
  return modality === "keyboard";
}

/**
 * A live tracker for the last real input, for agent `observe` metadata and
 * any host that needs "what did the user just do" outside a focus decision.
 *
 * Only `isTrusted` events count: an agent's synthetic `dispatchEvent` must
 * not stamp itself as keyboard or pointer input — that distinction is the
 * whole reason the tracker exists. `programmatic` is not an event here at
 * all: script focus inherits the last real modality, which is what
 * `modalityAfter` already encodes.
 * @experimental
 */
export interface InputModalityTracker {
  /** The modality after the last trusted input; `none` before any. */
  readonly current: InputModality;
  /** Fires when a trusted input changes the modality. */
  subscribe(listener: (modality: InputModality) => void): () => void;
  dispose(): void;
}

/**
 * Tracks keyboard vs pointer input on `root` (a Document or Element;
 * defaults to the global document). One tracker per root is the caller's
 * job — listeners are cheap, trackers are not free.
 * @experimental
 */
export function trackInputModality(
  root?: Document | HTMLElement,
): InputModalityTracker {
  const target: Document | HTMLElement | undefined =
    root ?? (typeof document === "undefined" ? undefined : document);
  let current: InputModality = "none";
  const listeners = new Set<(modality: InputModality) => void>();

  const note = (event: ModalityEvent): void => {
    const next = modalityAfter(current, event);
    if (next === current) {
      return;
    }
    current = next;
    for (const listener of listeners) {
      listener(next);
    }
  };

  const onKey = (event: Event): void => {
    if (event.isTrusted) {
      note("keydown");
    }
  };
  const onPointer = (event: Event): void => {
    if (event.isTrusted) {
      note("pointerdown");
    }
  };

  target?.addEventListener("keydown", onKey, true);
  target?.addEventListener("pointerdown", onPointer, true);

  return {
    get current() {
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      target?.removeEventListener("keydown", onKey, true);
      target?.removeEventListener("pointerdown", onPointer, true);
      listeners.clear();
    },
  };
}

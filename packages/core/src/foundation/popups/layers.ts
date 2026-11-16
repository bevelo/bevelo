// The open layers, bottom to top: which one hears Escape, which ones a reader
// must not reach, and which one an outside press belongs to.
//
// Nothing here touches the document. A layer is a record with a marker — the name
// the host uses for the element or portal it owns — so the stack can answer "must
// this layer be inert" without holding an element that a test cannot build, and
// so the DOM half (an Escape listener, an inert attribute, a press listener)
// stays in one place outside this folder.
//
// Three decisions are worth the words:
//
// 1. The stack is a list, not a tree. A popup opened from inside another popup is
//    above it, and nothing else about their nesting changes the answer: the
//    innermost open layer is the one the user is talking to. A tree would have to
//    be searched for "which branch am I on", and every component would have to
//    know its parent, which is exactly the coupling a portal removes.
// 2. Escape belongs to the innermost layer that accepts it, and a modal layer
//    that declines it holds the key. The page beneath a modal is unavailable, so
//    a dialog under a permanent modal must not close on Escape; a layer that is
//    merely a decoration opts out and passes the key down.
// 3. Inertness is a question about the list, not a flag on the layer. Everything
//    under the topmost modal is unreachable and everything above it is live (a
//    menu opened from inside a dialog works), so one `modal` bit per layer
//    answers it. A separate inert marker per layer would let a host mark a
//    non-modal layer inert and leave a modal one live, which is not a state the
//    components can express.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** What a host calls one of its layers: a portal name, an element id, a slot key. */
export type LayerMarker = string;

/**
 * What a layer accepts. The defaults describe the panel a pointer opened — a
 * popover, a menu, a tooltip — which is the common case; the fields it does not
 * accept have to be asked for by name.
 */
export interface LayerPolicy {
  /**
   * Whether the page beneath is unavailable while this layer is open. A modal
   * layer makes the layers under it inert and holds Escape even when it declines
   * it. Defaults to false.
   */
  readonly modal?: boolean;
  /**
   * Whether Escape may dismiss it. Defaults to true: Escape is the one gesture
   * the user can always make, and a layer that ignores it traps the keyboard.
   * Pass false for a decoration that has no way to be dismissed.
   */
  readonly escape?: boolean;
  /**
   * Whether a press outside may dismiss it. Defaults to true. A tooltip passes
   * false: the press belongs to whatever the user aimed at, and the host's own
   * pointer handling closes it on the way out.
   */
  readonly outsidePress?: boolean;
  /**
   * Whether focus leaving may dismiss it. Defaults to false. A menu opts in; a
   * dialog does not, because focus leaving a dialog is a bug in the page rather
   * than a request to close it, and a popover leaves focus on its trigger.
   */
  readonly focusOut?: boolean;
  /**
   * Whether the page scrolling under it may dismiss it. Defaults to false: a
   * popover repositions while the page moves, and a context menu is the case that
   * closes, so the exception opts in.
   */
  readonly scroll?: boolean;
}

/** One open layer, as the stack holds it and as a policy decision reads it. */
export interface LayerEntry {
  /** Increasing within a stack, so an ordering never depends on array position. */
  readonly id: number;
  readonly marker: LayerMarker;
  readonly modal: boolean;
  readonly escape: boolean;
  readonly outsidePress: boolean;
  readonly focusOut: boolean;
  readonly scroll: boolean;
}

/** A host's handle on its own entry. Releasing one it no longer owns does nothing. */
export interface LayerHandle {
  readonly id: number;
  readonly marker: LayerMarker;
  /** Removes the entry wherever it sits. Idempotent. */
  release(): void;
}

/** The stack of open layers, bottom to top. */
export interface LayerStack {
  /** Adds a layer above every open one. */
  push(marker: LayerMarker, policy?: LayerPolicy): LayerHandle;
  /** Removes this handle's entry; false when it was already gone. */
  release(handle: LayerHandle): boolean;
  /** Removes and returns the top layer, for a host tearing everything down. */
  pop(): LayerEntry | undefined;
  top(): LayerEntry | undefined;
  /** Whether this handle is the innermost layer, which owns presses and Escape. */
  isTop(handle: LayerHandle): boolean;
  /** A copy of the open layers, bottom to top. Safe to iterate while releasing. */
  entries(): readonly LayerEntry[];
  depth(): number;
}

/** The innermost open layer: the one the user is talking to. */
export function topLayer(entries: readonly LayerEntry[]): LayerEntry | undefined {
  return entries[entries.length - 1];
}

/**
 * The layer Escape belongs to: the innermost one that accepts it.
 *
 * A modal layer that declines it returns undefined rather than the next layer
 * down, because the page beneath a modal is unavailable: closing a dialog that a
 * permanent modal is covering would be a dismissal the user cannot see.
 */
export function escapeOwner(entries: readonly LayerEntry[]): LayerEntry | undefined {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry === undefined) {
      continue;
    }
    if (entry.escape) {
      return entry;
    }
    if (entry.modal) {
      return undefined;
    }
  }
  return undefined;
}

/**
 * The layers a reader must not reach: everything under the topmost modal.
 *
 * Markers, not entries, because a host applies this to elements. Duplicates are
 * dropped: a host that pushed the same marker twice (a popup reopened before its
 * close settled) must still get one answer per element.
 */
export function inertMarkers(entries: readonly LayerEntry[]): readonly LayerMarker[] {
  let barrier: number | undefined;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index]?.modal === true) {
      barrier = index;
      break;
    }
  }
  if (barrier === undefined || barrier === 0) {
    return [];
  }
  const markers: LayerMarker[] = [];
  const seen = new Set<LayerMarker>();
  for (let index = 0; index < barrier; index += 1) {
    const entry = entries[index];
    if (entry === undefined || seen.has(entry.marker)) {
      continue;
    }
    seen.add(entry.marker);
    markers.push(entry.marker);
  }
  return markers;
}

/**
 * A stack of open layers.
 *
 * The stack holds no element and installs no listener: it is the order, and the
 * order is what every other question in this folder is answered from. A host
 * binds it to its document once — one Escape listener, one press listener, one
 * inert pass — instead of each overlay deciding whether it is the innermost one.
 */
export function createLayerStack(): LayerStack {
  const open: LayerEntry[] = [];
  let sequence = 0;

  const indexOf = (handle: LayerHandle): number =>
    open.findIndex((entry) => entry.id === handle.id);

  const remove = (handle: LayerHandle): boolean => {
    const index = indexOf(handle);
    if (index === -1) {
      return false;
    }
    open.splice(index, 1);
    return true;
  };

  return {
    push(marker, policy = {}) {
      sequence += 1;
      const entry: LayerEntry = {
        id: sequence,
        marker,
        modal: policy.modal === true,
        escape: policy.escape !== false,
        outsidePress: policy.outsidePress !== false,
        focusOut: policy.focusOut === true,
        scroll: policy.scroll === true,
      };
      open.push(entry);
      const handle: LayerHandle = {
        id: entry.id,
        marker,
        release: () => {
          remove(handle);
        },
      };
      return handle;
    },
    release: remove,
    pop: () => open.pop(),
    top: () => topLayer(open),
    isTop: (handle) => open[open.length - 1]?.id === handle.id,
    entries: () => [...open],
    depth: () => open.length,
  };
}

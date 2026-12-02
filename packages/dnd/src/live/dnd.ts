// The coordinator: one store advanced by the pure reducer, zones and items registered by
// the host, input fed in, and the frame flow that reads layout, dispatches, and writes
// shifts, the preview and announcements. It also owns the drop and settle sequence.

import { createStore, frameLoopOf, getTransformAgnosticClientRect, startAutoscroll } from "@bevelo/runtime";
import type { ActivationOptions, FrameLoop, LayoutMove, Point, ReadableStore, Rect, Scroller } from "@bevelo/runtime";
import type { AutoscrollPolicy } from "@bevelo/runtime/geometry";
import { announcement, defaultMessages } from "../pure/a11y";
import type { DragMessages } from "../pure/a11y";
import { dragReducer, idle, placeholderOf, shiftOf } from "../pure/state";
import type { DragConfig, DragInput, DragLayout, DragState, DropResult, Modifiers, Operation } from "../pure/state";
import { createInput, isLiftKey, keyboardIntent, modifiersOf } from "./input";
import type { Input } from "./input";
import { INSTRUCTIONS_ID, joinLiveRegion } from "./live-region";
import type { LiveRegion } from "./live-region";
import { inPlacePreview } from "./preview";
import type { Preview, PreviewStrategy } from "./preview";
import { translate, createWriter } from "./writer";
import { createRegistry, scrollersOf } from "./zones";
import type { ZoneRecord, ZoneSpec } from "./zones";

/** A registered drop zone. Attach its element; call `update` with the latest spec every render. */
export interface DndZone {
  /** The element whose box is the zone and whose content holds the items. Returns the detach. */
  attach(el: HTMLElement): () => void;
  /** Replaces the spec. Changed `items` after a drop is the signal that the app committed. */
  update(spec: ZoneSpec): void;
  dispose(): void;
}

/** What a settle strategy animates after a drop. */
export interface SettleContext {
  /** Carried, shifted and preview elements: the painted rect before the drop, the layout rect after. */
  readonly moves: readonly LayoutMove[];
  readonly reducedMotion: boolean;
  readonly frame: FrameLoop;
  /** Aborted when a new drag starts. */
  readonly signal: AbortSignal;
}

/** Animates `moves` to rest. The engine has already written each inverse; resolve when done. */
export type SettleStrategy = (ctx: SettleContext) => Promise<void>;

/** Options for {@link createDnd}. Pass the latest through `update` on every render. */
export interface DndOptions<Op extends Operation> extends DragConfig<Op> {
  /** Called once per drop, synchronously in the drop event handler. Never for a null result. */
  onDrop(result: DropResult<Op>): void;
  /** Read at lift. A primary key in the set carries the whole set, in track order. */
  readonly selection?: () => Iterable<string>;
  /** Live-region text for a key. Default: the key. */
  readonly label?: (key: string) => string;
  /** Live-region messages; false writes none. Default: English. */
  readonly messages?: DragMessages | false;
  /** What follows the pointer: `clonePreview`, `overlayPreview` or the default `inPlacePreview`. */
  readonly preview?: PreviewStrategy;
  /** Animates the drop. Default: snap. */
  readonly settle?: SettleStrategy;
  /** How long to wait for the app's commit after `onDrop`, in ms. Default 250. */
  readonly commitTimeoutMs?: number;
  /** When a press becomes a drag; a function decides per press, null refuses it. */
  readonly activation?: ActivationOptions | ((event: PointerEvent) => ActivationOptions | null);
  /** Edge autoscroll of the zone under the pointer; false turns it off. */
  readonly autoscroll?: AutoscrollPolicy | false;
  readonly document?: Document;
  readonly frame?: FrameLoop;
}

/** The coordinator handle. Its store is read-only; only input advances a drag. */
export interface Dnd<Op extends Operation = Operation> {
  readonly state: ReadableStore<DragState<Op>>;
  /** The id of the instructions node handles name in `aria-describedby`. */
  readonly instructionsId: string;
  zone(spec: ZoneSpec): DndZone;
  /** Registers an item element; it is also the handle until `handle` names another. Returns the unregister. */
  item(key: string, el: HTMLElement, options?: { readonly disabled?: boolean }): () => void;
  /** Makes `el` the only element that starts drags of `key`. Returns the unregister. */
  handle(key: string, el: HTMLElement): () => void;
  /** The element `overlayPreview` moves. Returns the unregister. */
  overlay(el: HTMLElement): () => void;
  update(options: DndOptions<Op>): void;
  /** Cancels a running drag; it settles back like Escape. */
  cancel(): void;
  dispose(): void;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

type Dragging<Op extends Operation> = Extract<DragState<Op>, { readonly phase: "dragging" }>;

/** One drag, from lift until settled. */
interface Session {
  readonly preview: Preview;
  readonly primary: string;
  /** Teardown run when the drag ends: jobs, listeners, retains, deferred detaches. */
  readonly stops: (() => void)[];
  base: Rect | Point;
  pointer: Point | null;
  layout: DragLayout | null;
  full: boolean;
  reveal: boolean;
  scroll: { readonly scroller: Scroller; readonly by: Point } | null;
  message: string | null;
  // Drop sequence.
  dropped: boolean;
  from: Map<string, Rect>;
  previewFrom: Rect | null;
  copy: boolean;
  snapshot: Map<ZoneRecord, readonly string[] | number>;
  timer: ReturnType<typeof setTimeout> | undefined;
  committed: boolean;
  moves: LayoutMove[] | null;
  abort: AbortController | null;
}

function sameItems(a: readonly string[], b: readonly string[]): boolean {
  return a === b || (a.length === b.length && a.every((key, i) => key === b[i]));
}

/**
 * @experimental
 * Creates the drag-and-drop coordinator: register zones and items, and it runs pointer and
 * keyboard drags through `dragReducer`, writes sibling shifts and the preview, autoscrolls,
 * announces, and calls `onDrop` with a key-based result.
 */
export function createDnd<const Op extends Operation>(options: DndOptions<Op>): Dnd<Op> {
  let opts = options;
  const doc = options.document ?? (typeof document === "undefined" ? undefined : document);
  const frame = options.frame ?? frameLoopOf(doc);
  const view = doc?.defaultView ?? globalThis;
  const config: DragConfig<Op> = {
    get operations() {
      return opts.operations;
    },
    get policy() {
      return opts.policy;
    },
    get hysteresis() {
      return opts.hysteresis;
    },
    get rtl() {
      return opts.rtl;
    },
  } as DragConfig<Op>;
  const store = createStore<DragState<Op>, DragInput>(dragReducer(config), idle);
  const registry = createRegistry();
  const writer = createWriter();
  const handles = new Map<string, HTMLElement>();
  let overlayEl: HTMLElement | null = null;
  let input: Input | null = null;
  let region: LiveRegion | null = null;
  let session: Session | null = null;
  let pressed: Modifiers = { alt: false, shift: false, ctrl: false, meta: false };
  let pressedKey: string | null = null;
  let previous: DragState<Op> = idle;
  let expandTimer: ReturnType<typeof setTimeout> | undefined;
  let expandKey: string | null = null;
  let disposed = false;

  const dispatch = (event: DragInput): void => store.dispatch(event);
  const dragging = (): Dragging<Op> | null => {
    const state = store.get();
    return state.phase === "dragging" ? state : null;
  };
  const recordOf = (zoneId: string | undefined): ZoneRecord | undefined => {
    for (const record of registry.zones) if (record.spec.id === zoneId) return record;
    return undefined;
  };

  store.subscribe(() => {
    const next = store.get();
    const s = session;
    if (s === null) return;
    const before = previous;
    s.full ||=
      before.phase !== next.phase ||
      (before.phase === "dragging" &&
        next.phase === "dragging" &&
        (before.target !== next.target || before.operation !== next.operation || before.layout !== next.layout));
    frame.request();
    const messages = opts.messages ?? defaultMessages;
    if (messages !== false) {
      const text = announcement(before, next, messages, opts.label ?? ((key) => key));
      if (text !== undefined) s.message = text;
    }
    if (before.phase === "dragging" && next.phase === "dropping" && !s.dropped) settle(new Map(), null);
    previous = next;
    expandOn(next);
  });

  function expandOn(state: DragState<Op>): void {
    const key = state.phase === "dragging" ? (state.hit?.item?.key ?? null) : null;
    if (key === expandKey) return;
    view.clearTimeout(expandTimer);
    expandKey = key;
    const expand = state.phase === "dragging" ? recordOf(state.hit?.zoneId)?.spec.tree?.expand : undefined;
    if (key === null || expand === undefined) return;
    expandTimer = view.setTimeout(() => expand.onExpand(key), expand.afterMs);
  }

  function ensureInput(el: HTMLElement): Input {
    region ??= joinLiveRegion(el.ownerDocument);
    input ??= createInput(el.ownerDocument, {
      activation(key, handle, event) {
        if (store.get().phase === "dragging" || !canLift(key, handle)) return null;
        pressed = modifiersOf(event);
        pressedKey = key;
        const activation = opts.activation;
        return typeof activation === "function" ? activation(event) : activation;
      },
      activate: (at) => {
        if (pressedKey !== null) lift(pressedKey, at, pressed);
      },
      move(at) {
        if (session === null) return;
        session.pointer = at;
        frame.request();
      },
      release: () => drop(),
      cancel: () => cancelDrag(),
      keydown(key, handle, event) {
        if (store.get().phase === "dragging" || !isLiftKey(event.key) || !canLift(key, handle)) return;
        event.preventDefault();
        lift(key, null, modifiersOf(event));
      },
    });
    return input;
  }

  function canLift(key: string, el: HTMLElement): boolean {
    const item = registry.items.get(key);
    const handle = handles.get(key);
    return item !== undefined && !item.disabled && (handle === undefined || handle === el);
  }

  /** Starts a drag of `key`: at a pointer position, or from the keyboard when `at` is null. */
  function lift(key: string, at: Point | null, modifiers: Modifiers): void {
    if (disposed || dragging() !== null) return;
    if (session !== null) finish();
    const item = registry.items.get(key);
    if (item === undefined) return;
    for (const record of registry.zones) {
      record.dirty = true;
      record.scrollers = null;
    }
    const layout = registry.layout(null);
    const rect = getTransformAgnosticClientRect(item.el);
    const pointer = at ?? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const ids = opts.selection === undefined ? [key] : [...opts.selection()];
    const preview = (opts.preview ?? inPlacePreview)(item.el, overlayEl, rect);
    const s: Session = {
      preview,
      primary: key,
      stops: [],
      base: preview.base(),
      pointer: null,
      layout: null,
      full: true,
      reveal: false,
      scroll: null,
      message: null,
      dropped: false,
      from: new Map(),
      previewFrom: null,
      copy: false,
      snapshot: new Map(),
      timer: undefined,
      committed: false,
      moves: null,
      abort: null,
    };
    session = s;
    dispatch({ type: "start", ids, primary: key, input: at === null ? "keyboard" : "pointer", pointer, layout, modifiers });
    const state = dragging();
    if (state === null) {
      finish();
      return;
    }
    for (const record of registry.zones) {
      const { source } = record.spec;
      if (source === undefined) continue;
      const track = source.track();
      const keys = state.source.carried.filter((carried) => track.indexOf(carried) >= 0);
      if (keys.length > 0) s.stops.push(source.retain(keys));
    }
    s.stops.push(
      frame.job({ kind: "read", beat: "input", name: "dnd-read", run: read }),
      frame.job({ kind: "compute", beat: "intent", name: "dnd-intent", run: compute }),
      frame.job({ kind: "write", beat: "write", name: "dnd-write", run: write }),
      frame.keepAlive(),
    );
    if (opts.autoscroll !== false && at !== null) {
      s.stops.push(
        startAutoscroll({
          frame,
          ...(opts.autoscroll === undefined ? {} : { policy: opts.autoscroll }),
          pointer: () => dragging()?.pointer ?? null,
          scrollers: () => {
            const current = dragging();
            const record = recordOf(current?.hit?.zoneId ?? current?.source.zoneId);
            return record === undefined ? [] : scrollersOf(record);
          },
        }),
      );
    }
    const target = item.el.ownerDocument;
    const onKey = (event: KeyboardEvent): void => keyboard(event);
    const onBlur = (): void => cancelDrag();
    target.addEventListener("keydown", onKey, true);
    target.addEventListener("keyup", onKey, true);
    target.defaultView?.addEventListener("blur", onBlur);
    s.stops.push(() => {
      target.removeEventListener("keydown", onKey, true);
      target.removeEventListener("keyup", onKey, true);
      target.defaultView?.removeEventListener("blur", onBlur);
    });
    frame.request();
  }

  function keyboard(event: KeyboardEvent): void {
    const state = dragging();
    if (state === null) return;
    dispatch({ type: "modifiers", modifiers: modifiersOf(event) });
    if (event.type !== "keydown" || state.input !== "keyboard") return;
    const zone = state.layout.zones.find((z) => z.id === (state.hit?.zoneId ?? state.source.zoneId));
    const intent = keyboardIntent(event.key, zone?.axis ?? "y", zone?.kind === "tree", opts.rtl === true);
    if (intent === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (intent.type === "drop") drop();
    else if (intent.type === "cancel") cancelDrag();
    else if (intent.type === "step") {
      dispatch({ type: "step", direction: intent.direction });
      if (session !== null) session.reveal = true;
    }
  }

  /** Read pass: zone geometry, the preview base, a reveal's scroll, and post-commit rects. */
  function read(): void {
    const s = session;
    if (s === null) return;
    const state = store.get();
    if (state.phase === "dragging") {
      s.layout = registry.layout(state.layout);
      s.base = s.preview.base();
      if (s.reveal) reveal(s, state);
      return;
    }
    for (const [record, before] of s.snapshot) {
      const { source } = record.spec;
      if (source !== undefined && source.track().version !== before) commit();
    }
    if (!s.committed || s.moves !== null) return;
    const moves: LayoutMove[] = [];
    const add = (key: string, from: Rect | null | undefined): void => {
      const el = registry.items.get(key)?.el;
      if (from === null || from === undefined || el === undefined || !el.isConnected) return;
      moves.push({ el, from, to: getTransformAgnosticClientRect(el) });
    };
    for (const [key, from] of s.from) add(key, from);
    if (!s.copy && state.phase === "dropping") for (const key of state.source.carried) add(key, s.previewFrom);
    s.moves = moves;
  }

  /** Read pass part of a keyboard step: the scroll that brings the gap into view. */
  function reveal(s: Session, state: Dragging<Op>): void {
    const record = recordOf(state.hit?.zoneId);
    const zone = state.layout.zones.find((z) => z.id === state.hit?.zoneId);
    const placeholder = placeholderOf(state);
    const scroller = record === undefined ? undefined : scrollersOf(record)[0];
    if (record?.spec.source !== undefined || zone === undefined || placeholder === null || scroller === undefined) return;
    s.reveal = false;
    const y = zone.axis === "y";
    const box = scroller.viewport();
    const start = (y ? zone.origin.y : zone.origin.x) + placeholder.start;
    const end = start + placeholder.size;
    const low = y ? box.y : box.x;
    const high = low + (y ? box.height : box.width);
    const by = start < low ? start - low : end > high ? end - high : 0;
    if (by !== 0) s.scroll = { scroller, by: y ? { x: 0, y: by } : { x: by, y: 0 } };
  }

  function compute(): void {
    const s = session;
    if (s === null) return;
    if (s.layout !== null && dragging() !== null) dispatch({ type: "layout", layout: s.layout });
    s.layout = null;
    if (s.pointer !== null) dispatch({ type: "move", pointer: s.pointer });
    s.pointer = null;
  }

  /** Write pass: shifts and preview while dragging; the inverse and settle once measured after a drop. */
  function write(): void {
    const s = session;
    if (s === null) return;
    const state = store.get();
    if (state.phase === "dragging") {
      const { pointer, source } = state;
      const at = { x: pointer.x - source.grab.x - s.base.x, y: pointer.y - source.grab.y - s.base.y };
      writer.drag(state, registry.items, registry.zoneElements(), { el: s.preview.el, at }, s.full);
      s.full = false;
      if (s.scroll !== null) s.scroll.scroller.scrollBy(s.scroll.by);
      s.scroll = null;
      if (s.reveal && state.input === "keyboard") {
        const record = recordOf(state.hit?.zoneId);
        const index = state.hit?.item?.index;
        if (record?.spec.source !== undefined && index !== undefined) record.spec.source.reveal(index);
        s.reveal = false;
      }
    } else if (s.moves !== null && s.abort === null) {
      writer.reset();
      if (s.preview.owned) s.preview.el.remove();
      else if (s.preview.el === overlayEl) writer.put(s.preview.el, "visibility", "hidden");
      const strategy = opts.settle;
      const moves = s.moves;
      s.abort = new AbortController();
      if (strategy === undefined || moves.length === 0) {
        finish();
      } else {
        for (const move of moves) {
          writer.put(move.el as HTMLElement, "transform", translate({ x: move.from.x - move.to.x, y: move.from.y - move.to.y }));
        }
        const signal = s.abort.signal;
        strategy({ moves, reducedMotion: typeof view.matchMedia === "function" && view.matchMedia(REDUCED_MOTION).matches, frame, signal }).then(
          () => signal.aborted || finish(),
          () => signal.aborted || finish(),
        );
      }
    }
    if (s.message !== null) region?.say(s.message);
    s.message = null;
  }

  /** Ends the drag: `drop` for a result, otherwise a cancel. Painted rects are read first. */
  function end(type: "drop" | "cancel"): void {
    const s = session;
    const state = dragging();
    if (s === null || state === null) return;
    if (s.pointer !== null && type === "drop") dispatch({ type: "move", pointer: s.pointer });
    s.pointer = null;
    const from = new Map<string, Rect>();
    for (const [key, { el }] of registry.items) {
      const shift = shiftOf(store.get(), key);
      if (shift.x !== 0 || shift.y !== 0) from.set(key, el.getBoundingClientRect());
    }
    const previewFrom = s.preview.el.getBoundingClientRect();
    s.dropped = true;
    dispatch({ type });
    const after = store.get();
    const result = after.phase === "dropping" ? after.result : null;
    if (state.input === "pointer") suppressClick(s.preview.el.ownerDocument);
    if (result !== null) {
      s.copy = result.operation === "copy";
      for (const record of registry.zones) {
        const { source, items } = record.spec;
        s.snapshot.set(record, source === undefined ? items : source.track().version);
      }
      opts.onDrop(result);
    }
    settle(from, previewFrom, result !== null);
  }

  function settle(from: Map<string, Rect>, previewFrom: Rect | null, wait = false): void {
    const s = session;
    if (s === null) return;
    s.dropped = true;
    s.from = from;
    s.previewFrom = previewFrom;
    if (wait) s.timer = view.setTimeout(commit, opts.commitTimeoutMs ?? 250);
    else commit();
  }

  function commit(): void {
    const s = session;
    if (s === null || s.committed) return;
    view.clearTimeout(s.timer);
    s.committed = true;
    s.snapshot.clear();
    frame.request();
  }

  const drop = (): void => end("drop");
  const cancelDrag = (): void => end("cancel");

  /** Tears the drag down at once: restores styles, removes the clone, releases retains, settles. */
  function finish(): void {
    const s = session;
    if (s === null) return;
    session = null;
    s.abort?.abort();
    view.clearTimeout(s.timer);
    view.clearTimeout(expandTimer);
    expandKey = null;
    for (const stop of s.stops.splice(0)) stop();
    writer.reset();
    if (s.preview.owned) s.preview.el.remove();
    const state = store.get();
    if (state.phase === "dragging") dispatch({ type: "cancel" });
    dispatch({ type: "settled" });
    previous = store.get();
    const doc = s.preview.el.ownerDocument;
    if (doc.activeElement === null || doc.activeElement === doc.body) {
      (handles.get(s.primary) ?? registry.items.get(s.primary)?.el)?.focus({ preventScroll: true });
    }
  }

  /** A pointer drag ends with a click on the element it started from; that click is not the host's. */
  function suppressClick(target: Document): void {
    const stop = (event: Event): void => {
      event.stopPropagation();
      event.preventDefault();
    };
    target.addEventListener("click", stop, { capture: true, once: true });
    view.setTimeout(() => target.removeEventListener("click", stop, true), 0);
  }

  /** Detaches now, or when the drag ends if `key` is being dragged (the tracker owns its press). */
  function deferWhileDragging(key: string, detach: () => void): void {
    const s = session;
    if (s !== null && s.primary === key) s.stops.push(detach);
    else detach();
  }

  function touched(): void {
    if (session === null) return;
    for (const record of registry.zones) record.dirty = true;
    session.full = true;
    frame.request();
  }

  return {
    state: { get: store.get, subscribe: store.subscribe },
    instructionsId: INSTRUCTIONS_ID,
    zone(spec) {
      const record: ZoneRecord = { spec, el: null, dirty: true, track: null, zone: null, scrollers: null, stopSize: null };
      registry.zones.add(record);
      let detach: (() => void) | null = null;
      return {
        attach(el) {
          detach?.();
          const off = registry.attach(record, el, () => session !== null && frame.request());
          detach = off;
          touched();
          return () => {
            off();
            if (detach === off) detach = null;
            touched();
          };
        },
        update(next) {
          const before = record.spec.items;
          record.spec = next;
          if (before === undefined || next.items === undefined || !sameItems(before, next.items)) record.dirty = true;
          const snapshot = session?.snapshot.get(record);
          if (Array.isArray(snapshot) && next.items !== undefined && !sameItems(snapshot, next.items)) commit();
          touched();
        },
        dispose() {
          detach?.();
          registry.zones.delete(record);
          touched();
        },
      };
    },
    item(key, el, itemOptions) {
      const record = { el, disabled: itemOptions?.disabled === true };
      registry.items.set(key, record);
      const unbind = ensureInput(el).bind(el, key);
      touched();
      return () => {
        if (registry.items.get(key) === record) registry.items.delete(key);
        deferWhileDragging(key, unbind);
        touched();
      };
    },
    handle(key, el) {
      handles.set(key, el);
      const unbind = ensureInput(el).bind(el, key);
      return () => {
        if (handles.get(key) === el) handles.delete(key);
        deferWhileDragging(key, unbind);
      };
    },
    overlay(el) {
      overlayEl = el;
      return () => {
        if (overlayEl === el) overlayEl = null;
      };
    },
    update(next) {
      opts = next;
    },
    cancel: cancelDrag,
    dispose() {
      if (disposed) return;
      disposed = true;
      finish();
      input?.dispose();
      region?.release();
      registry.zones.clear();
      registry.items.clear();
    },
  };
}

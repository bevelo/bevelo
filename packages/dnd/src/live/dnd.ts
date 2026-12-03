// The coordinator: one store advanced by the pure reducer, zones and items registered by
// the host, pointer and keyboard input fed in, and the frame flow that reads layout,
// dispatches, and writes shifts, the preview and announcements. It also owns the drop:
// it waits for the app's commit, then runs the settle strategy, if any.

import { createPointerTracker, createStore, frameLoopOf, getTransformAgnosticClientRect, startAutoscroll } from "@bevelo/runtime";
import type { ActivationOptions, FrameLoop, Point, PointerTracker, ReadableStore } from "@bevelo/runtime";
import type { AutoscrollPolicy } from "@bevelo/runtime/geometry";
import { announcement, defaultMessages } from "../pure/a11y";
import type { DragMessages } from "../pure/a11y";
import { dragReducer, idle, placeholderOf } from "../pure/state";
import type { DragConfig, DragInput, DragLayout, DragState, DropResult, Modifiers, Operation } from "../pure/state";
import { isLiftKey, keyboardIntent, modifiersOf } from "./input";
import { INSTRUCTIONS_ID, joinLiveRegion } from "./live-region";
import type { LiveRegion } from "./live-region";
import { inPlacePreview } from "./preview";
import type { Preview, PreviewStrategy } from "./preview";
import type { SettleRun, SettleStrategy } from "./settle";
import { createWriter } from "./writer";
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
  /** Animates the drop, such as `flipSettle(animate)`. Default: snap. */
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

type Dragging<Op extends Operation> = Extract<DragState<Op>, { readonly phase: "dragging" }>;

/** After the drop: waiting for the app's commit, committed, measured, settling. */
const WAITING = 0;
const COMMITTED = 1;
const MEASURED = 2;
const SETTLING = 3;
type Stage = typeof WAITING | typeof COMMITTED | typeof MEASURED | typeof SETTLING;

/** One drag, from lift until settled. */
interface Session {
  readonly preview: Preview;
  readonly primary: string;
  /** Teardown run when the drag ends: jobs, listeners, retains, deferred detaches. */
  readonly stops: (() => void)[];
  base: Point;
  pointer: Point | null;
  layout: DragLayout | null;
  full: boolean;
  reveal: boolean;
  /** A keyboard step's scroll, read in the read pass and run in the write pass. */
  scroll: (() => void) | null;
  message: string | null;
  dropped: boolean;
  stage: Stage;
  /** What each zone's commit signal was at the drop: its items, or its source's track version. */
  snapshot: (readonly [ZoneRecord, unknown])[];
  timer: ReturnType<typeof setTimeout> | undefined;
  settle: SettleRun | undefined;
  abort: AbortController | undefined;
}

const sameItems = (a: readonly string[], b: readonly string[]): boolean =>
  a === b || (a.length === b.length && a.every((key, i) => key === b[i]));

/** A zone's commit signal: a virtual zone's track version, a measured zone's items. */
const commitSignal = (record: ZoneRecord): unknown => record.spec.source?.track().version ?? record.spec.items;

/** Adds a listener and returns its removal. */
function listen<E extends Event>(target: EventTarget, type: string, listener: (event: E) => void, capture = false): () => void {
  target.addEventListener(type, listener as EventListener, capture);
  return () => target.removeEventListener(type, listener as EventListener, capture);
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
  const store = createStore<DragState<Op>, DragInput>((state, input) => dragReducer(opts)(state, input), idle);
  const registry = createRegistry();
  const writer = createWriter();
  const handles = new Map<string, HTMLElement>();
  /** The key each bound element starts drags of. */
  const bound = new Map<EventTarget, string>();
  let overlayEl: HTMLElement | null = null;
  let tracker: PointerTracker | null = null;
  let region: LiveRegion | null = null;
  let session: Session | null = null;
  let pressed: { readonly key: string; readonly modifiers: Modifiers } | null = null;
  let previous: DragState<Op> = idle;
  let hovered: { readonly key: string | null; readonly expand: ((key: string | null) => void) | undefined } = { key: null, expand: undefined };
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
    previous = next;
    s.full ||=
      before.phase !== next.phase ||
      (before.phase === "dragging" &&
        next.phase === "dragging" &&
        (before.target !== next.target || before.operation !== next.operation || before.layout !== next.layout));
    frame.request();
    const messages = opts.messages ?? defaultMessages;
    if (messages !== false) s.message = announcement(before, next, messages, opts.label ?? String) ?? s.message;
    if (before.phase === "dragging" && next.phase === "dropping" && !s.dropped) {
      s.dropped = true;
      commit();
    }
    hover(next.phase === "dragging" ? next : null);
  });

  /** Tells a tree zone's `expand` which row the preview rests on, and the previous zone that it left. */
  function hover(state: Dragging<Op> | null): void {
    const key = state?.hit?.item?.key ?? null;
    if (key === hovered.key) return;
    hovered.expand?.(null);
    hovered = { key, expand: recordOf(state?.hit?.zoneId)?.spec.tree?.expand };
    if (key !== null) hovered.expand?.(key);
  }

  function canLift(key: string, el: HTMLElement): boolean {
    const item = registry.items.get(key);
    const handle = handles.get(key);
    return dragging() === null && item !== undefined && !item.disabled && (handle === undefined || handle === el);
  }

  /** Makes `el` start drags of `key` by pointer and keyboard. Returns the detach. */
  function bind(el: HTMLElement, key: string): () => void {
    region ??= joinLiveRegion(el.ownerDocument);
    // One pointer tracker for every handle. It calls the activation resolver from the
    // pressed handle's own listener, so `currentTarget` names the handle and its key.
    tracker ??= createPointerTracker({
      document: el.ownerDocument,
      activation(event) {
        const handle = event.currentTarget as HTMLElement;
        const key = bound.get(handle);
        if (key === undefined || !canLift(key, handle)) return null;
        pressed = { key, modifiers: modifiersOf(event) };
        const { activation } = opts;
        return typeof activation === "function" ? activation(event) : activation;
      },
      onSignal(signal) {
        const at = { x: signal.x, y: signal.y };
        if (signal.phase === "activate") {
          if (pressed !== null) lift(pressed.key, at, pressed.modifiers);
        } else if (signal.phase === "move") {
          if (session === null) return;
          session.pointer = at;
          frame.request();
        } else if (signal.phase !== "press") {
          end(signal.phase === "release" ? "drop" : "cancel");
        }
      },
    });
    bound.set(el, key);
    const offKey = listen<KeyboardEvent>(el, "keydown", (event) => {
      if (!isLiftKey(event.key) || !canLift(key, el)) return;
      event.preventDefault();
      lift(key, null, modifiersOf(event));
    });
    const detach = tracker.attach(el);
    return () => {
      if (bound.get(el) === key) bound.delete(el);
      offKey();
      detach();
    };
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
      stage: WAITING,
      snapshot: [],
      timer: undefined,
      settle: undefined,
      abort: undefined,
    };
    session = s;
    dispatch({
      type: "start",
      ids: opts.selection === undefined ? [key] : [...opts.selection()],
      primary: key,
      input: at === null ? "keyboard" : "pointer",
      pointer: at ?? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      layout,
      modifiers,
    });
    const state = dragging();
    if (state === null) return finish();
    for (const { spec } of registry.zones) {
      const track = spec.source?.track();
      const keys = track === undefined ? [] : state.source.carried.filter((carried) => track.indexOf(carried) >= 0);
      if (keys.length > 0) s.stops.push(spec.source!.retain(keys));
    }
    const target = item.el.ownerDocument;
    s.stops.push(
      frame.job({ kind: "read", beat: "input", name: "dnd-read", run: read }),
      frame.job({ kind: "compute", beat: "intent", name: "dnd-intent", run: compute }),
      frame.job({ kind: "write", beat: "write", name: "dnd-write", run: write }),
      frame.keepAlive(),
      listen(target, "keydown", keyboard, true),
      listen(target, "keyup", keyboard, true),
      listen(target.defaultView ?? view, "blur", () => end("cancel")),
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
    if (intent.type !== "step") return end(intent.type);
    dispatch({ type: "step", direction: intent.direction });
    if (session !== null) session.reveal = true;
  }

  /** Read pass: zone geometry, the preview base, a reveal's scroll; after a drop, the commit and the settle's reads. */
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
      const now = commitSignal(record);
      if (now !== before && !(Array.isArray(now) && sameItems(now, before as string[]))) commit();
    }
    if (s.stage !== COMMITTED) return;
    s.stage = MEASURED;
    s.settle?.read();
  }

  /** Read pass part of a keyboard step in a measured zone: the scroll that brings the gap into view. */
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
    if (by !== 0) s.scroll = () => scroller.scrollBy(y ? { x: 0, y: by } : { x: by, y: 0 });
  }

  function compute(): void {
    const s = session;
    if (s === null) return;
    if (s.layout !== null && dragging() !== null) dispatch({ type: "layout", layout: s.layout });
    s.layout = null;
    if (s.pointer !== null) dispatch({ type: "move", pointer: s.pointer });
    s.pointer = null;
  }

  /** Write pass: shifts and preview while dragging; once measured after a drop, the reset and the settle. */
  function write(): void {
    const s = session;
    if (s === null) return;
    const state = store.get();
    if (state.phase === "dragging") {
      const { pointer, source, hit } = state;
      const at = { x: pointer.x - source.grab.x - s.base.x, y: pointer.y - source.grab.y - s.base.y };
      writer.drag(state, registry.items, registry.zoneElements(), { el: s.preview.el, at }, s.full);
      s.full = false;
      s.scroll?.();
      s.scroll = null;
      const virtual = recordOf(hit?.zoneId)?.spec.source;
      if (s.reveal && state.input === "keyboard" && virtual !== undefined && hit?.item) {
        virtual.reveal(hit.item.index);
        s.reveal = false;
      }
    } else if (s.stage === MEASURED) {
      s.stage = SETTLING;
      writer.reset();
      if (s.preview.owned) s.preview.el.remove();
      else if (s.preview.el === overlayEl) writer.put(s.preview.el, "visibility", "hidden");
      const done = s.settle?.write();
      const settled = (): void => {
        if (session === s) finish();
      };
      if (done === undefined) finish();
      else done.then(settled, settled);
    }
    if (s.message !== null) region?.say(s.message);
    s.message = null;
  }

  /** Ends the drag: `drop` for a result, otherwise a cancel. The settle strategy reads painted rects first. */
  function end(type: "drop" | "cancel"): void {
    const s = session;
    if (s === null || dragging() === null) return;
    if (s.pointer !== null && type === "drop") dispatch({ type: "move", pointer: s.pointer });
    s.pointer = null;
    const state = dragging()!;
    s.dropped = true;
    dispatch({ type });
    const after = store.get();
    const result = after.phase === "dropping" ? after.result : null;
    if (state.input === "pointer") suppressClick(s.preview.el.ownerDocument);
    if (opts.settle !== undefined) {
      s.abort = new AbortController();
      s.settle = opts.settle({
        state,
        result,
        items: registry.items,
        preview: s.preview.el,
        transform(el, value) {
          writer.put(el, "transformOrigin", "0 0");
          writer.put(el, "transform", value);
        },
        frame,
        signal: s.abort.signal,
      });
    }
    if (result === null) return commit();
    s.snapshot = [...registry.zones].map((record) => [record, commitSignal(record)] as const);
    opts.onDrop(result);
    s.timer = view.setTimeout(commit, opts.commitTimeoutMs ?? 250);
  }

  function commit(): void {
    const s = session;
    if (s === null || s.stage !== WAITING) return;
    view.clearTimeout(s.timer);
    s.stage = COMMITTED;
    s.snapshot = [];
    frame.request();
  }

  /** Tears the drag down at once: restores styles, removes the clone, releases retains, settles. */
  function finish(): void {
    const s = session;
    if (s === null) return;
    session = null;
    s.abort?.abort();
    view.clearTimeout(s.timer);
    hover(null);
    for (const stop of s.stops.splice(0)) stop();
    writer.reset();
    if (s.preview.owned) s.preview.el.remove();
    if (dragging() !== null) dispatch({ type: "cancel" });
    dispatch({ type: "settled" });
    previous = store.get();
    const doc = s.preview.el.ownerDocument;
    if (doc.activeElement === null || doc.activeElement === doc.body) {
      (handles.get(s.primary) ?? registry.items.get(s.primary)?.el)?.focus({ preventScroll: true });
    }
  }

  /** A pointer drag ends with a click on the element it started from; that click is not the host's. */
  function suppressClick(target: Document): void {
    const off = listen(
      target,
      "click",
      (event) => {
        event.stopPropagation();
        event.preventDefault();
        off();
      },
      true,
    );
    view.setTimeout(off, 0);
  }

  /** Detaches now, or when the drag ends if `key` is being dragged (the tracker owns its press). */
  function deferWhileDragging(key: string, detach: () => void): void {
    if (session?.primary === key) session.stops.push(detach);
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
      const record: ZoneRecord = { spec, el: null, dirty: true, track: null, zone: null, inputs: [], scrollers: null, stopSize: null };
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
          if (before === undefined || next.items === undefined || !sameItems(before, next.items)) record.dirty = true;
          record.spec = next;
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
      const unbind = bind(el, key);
      touched();
      return () => {
        if (registry.items.get(key) === record) registry.items.delete(key);
        deferWhileDragging(key, unbind);
        touched();
      };
    },
    handle(key, el) {
      handles.set(key, el);
      const unbind = bind(el, key);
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
    cancel: () => end("cancel"),
    dispose() {
      if (disposed) return;
      disposed = true;
      finish();
      tracker?.dispose();
      region?.release();
      registry.zones.clear();
      registry.items.clear();
    },
  };
}

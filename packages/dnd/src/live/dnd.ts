// The coordinator: one store advanced by the pure reducer, zones and items registered by
// the host, pointer and keyboard input fed in, and the frame flow that reads layout,
// dispatches, and writes shifts, the preview and announcements. It also owns the drop:
// it waits for the app's commit, then runs the settle strategy, if any. Everything beyond
// one list is a plugin: several zones, trees, virtual zones, selection, the other
// operations and autoscroll.

import { createPointerTracker, createStore, frameLoopOf } from "@bevelo/runtime";
import type { ActivationOptions, CancelReason as PointerCancelReason, FrameLoop, Point, PointerTracker, ReadableStore } from "@bevelo/runtime";
import { announcement, defaultMessages } from "../pure/a11y";
import type { DragMessages } from "../pure/a11y";
import { dragReducer, idle, placeholderOf } from "../pure/state";
import type { AnyPlugin, DragCancelReason, DragConfig, DragInput, DragLayout, DragPlugin, DragState, Dragging, DropResult, DropTarget, EntityIdentity, Modifiers, Operation } from "../pure/state";
import { isLiftKey, keyboardIntent, modifiersOf } from "./input";
import { INSTRUCTIONS_ID, joinLiveRegion } from "./live-region";
import type { LiveRegion } from "./live-region";
import { inPlacePreview } from "./preview";
import type { Preview, PreviewStrategy } from "./preview";
import type { SettleRun, SettleStrategy } from "./settle";
import { createWriter, styleChannel } from "./writer";
import type { DragChannelFactory } from "./writer";
import { createRegistry, recordIn, scrollersOf } from "./zones";
import type { AnyZoneSpec, ZoneReader, ZoneRecord, ZoneSpec } from "./zones";


/** Whether two targets imply the same item translations; facts are presentation metadata. */
function sameSpatialTarget(a: DropTarget | null, b: DropTarget | null): boolean {
  if (a === null || b === null || a.kind !== b.kind) return a === b;
  if (a.zoneId !== b.zoneId) return false;
  if (a.kind === "gap" && b.kind === "gap") {
    if (a.siblingShifts === false && b.siblingShifts === false) return true;
    return a.index === b.index;
  }
  return b.kind === "item" && a.kind === "item" && a.index === b.index && a.key === b.key && a.shift.x === b.shift.x && a.shift.y === b.shift.y;
}

/** What a plugin sees of the running drag. One per drag, from lift until it settles. */
export interface LiveDrag {
  readonly frame: FrameLoop;
  /** The drag now; null once it dropped. */
  state(): Dragging | null;
  /** The registered zones, live. */
  readonly zones: ReadonlySet<ZoneRecord>;
  /** Scratch space a plugin keeps for the length of one drag. */
  readonly memo: Record<string, unknown>;
}

/**
 * A coordinator plugin: reducer hooks plus the live ones below. Pass plugins in `plugins`;
 * one that is never imported ships none of its code. The type parameters say what it allows:
 * operations, a zone spec shape beside `items`, and fields on every zone spec.
 */
export interface DndPlugin<Op extends Operation = never, Shape = never, Extra = never>
  extends DragPlugin<Op, Shape, Extra>,
    ZoneReader {
  /** `selection()`: the keys chosen when a lift starts. */
  readonly ids?: () => Iterable<string>;
  /** Runs once a drag lifted, with how; returns what undoes it when the drag ends. */
  readonly lift?: (drag: LiveDrag, pointer: boolean) => (() => void) | undefined;
  /** Hears every state change of a drag; null once it ends. */
  readonly change?: (drag: LiveDrag, state: Dragging | null) => void;
  /** What a zone's commit signal is when it is not its `items`. */
  readonly signal?: (spec: AnyZoneSpec) => unknown;
  /** Read pass of a keyboard step: the write that brings `index` of the zone into view, or undefined to scroll it the measured way. */
  readonly reveal?: (spec: AnyZoneSpec, index: number) => (() => void) | undefined;
}

/** Plugins as `createDnd` takes them. */
export type DndPlugins = readonly DndPlugin<any, any, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any

type TypesOf<P> = P extends DragPlugin<infer Op, infer Shape, infer Extra> ? { op: Op; shape: Shape; extra: Extra } : never;
type Intersect<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void ? I : never;

/** The operations `plugins` allow: `operations()`'s list, else "move". */
export type OperationsOf<P extends DndPlugins> = [TypesOf<P[number]>["op"]] extends [never] ? "move" : TypesOf<P[number]>["op"];

/** The zone spec `plugins` accept. */
export type ZoneSpecOf<P extends DndPlugins> = ZoneSpec<
  TypesOf<P[number]>["shape"],
  [TypesOf<P[number]>["extra"]] extends [never] ? never : Intersect<TypesOf<P[number]>["extra"]>
>;

/** Options for one registered drag item. */
export interface DndItemOptions {
  readonly disabled?: boolean;
  /** Stable interaction identity used by entity-aware zone priority. Not a business payload. */
  readonly entity?: EntityIdentity;
}

/** A registered drop zone. Attach its element; call `update` with the latest spec every render. */
export interface DndZone<Spec = ZoneSpec> {
  /** The element whose box is the zone and whose content holds the items. Returns the detach. */
  attach(el: HTMLElement): () => void;
  /** Replaces the spec. Changed `items` after a drop is the signal that the app committed. */
  update(spec: Spec): void;
  dispose(): void;
}

/** Options for {@link createDnd}. Pass the latest through `update` on every render. */
export interface DndOptions<Op extends Operation = "move", P extends DndPlugins = DndPlugins> extends Omit<DragConfig<Op>, "plugins"> {
  /** Called once per drop, synchronously in the drop event handler. Never for a null result. */
  onDrop(result: DropResult<Op>): void;
  /** What the drag can do beyond one list: `boardZones()`, `treeZones()`, `virtualZones()`, `selection()`, `operations()`, `autoscroll()`. */
  readonly plugins?: P;
  /** Live-region text for a key. Default: the key. */
  readonly label?: (key: string) => string;
  /** Live-region messages; false writes none. Default: English, on. */
  readonly messages?: DragMessages | false;
  /** What follows the pointer: `clonePreview`, `overlayPreview` or the default `inPlacePreview`. */
  readonly preview?: PreviewStrategy;
  /** Animates the drop, such as `flipSettle(animate)`. Default: snap. */
  readonly settle?: SettleStrategy;
  /** Where shifts and hiding are written: `styleChannel` (the default) or `varsChannel`. Read once, at creation. */
  readonly channel?: DragChannelFactory;
  /** How long to wait for the app's commit after `onDrop`, in ms. Default 250. */
  readonly commitTimeoutMs?: number;
  /** When a press becomes a drag; a function decides per press, null refuses it. */
  readonly activation?: ActivationOptions | ((event: PointerEvent) => ActivationOptions | null);
  /** Whether a lift key starts a keyboard drag. Default: the handle itself must be the target. */
  readonly keyboardActivation?: (event: KeyboardEvent) => boolean;
  readonly document?: Document;
  readonly frame?: FrameLoop;
}

/** The coordinator handle. Its store is read-only; only input advances a drag. */
export interface Dnd<Op extends Operation = Operation, Spec = ZoneSpec> {
  readonly state: ReadableStore<DragState<Op>>;
  /** The id of the instructions node handles name in `aria-describedby`. */
  readonly instructionsId: string;
  /** Registers a zone. A second zone needs `boardZones()`. */
  zone(spec: Spec): DndZone<Spec>;
  /** Registers an item element; it is also the handle until `handle` names another. Returns the unregister. */
  item(key: string, el: HTMLElement, options?: DndItemOptions): () => void;
  /** Makes `el` the only element that starts drags of `key`. Returns the unregister. */
  handle(key: string, el: HTMLElement): () => void;
  /** The element `overlayPreview` moves. Returns the unregister. */
  overlay(el: HTMLElement): () => void;
  update(options: DndOptions<Op, DndPlugins>): void;
  /** Cancels a running drag; it settles back like Escape. */
  cancel(): void;
  dispose(): void;
}

/** After the drop: waiting for the app's commit, committed, measured, settling. */
const WAITING = 0;
const COMMITTED = 1;
const MEASURED = 2;
const SETTLING = 3;
type Stage = typeof WAITING | typeof COMMITTED | typeof MEASURED | typeof SETTLING;

/** One drag, from lift until settled. */
interface Session extends LiveDrag {
  readonly preview: Preview;
  readonly primary: string;
  /** Teardown run when the drag ends: jobs, listeners, plugin lifts, deferred detaches. */
  readonly stops: (() => void)[];
  base: Point;
  pointer?: Point | null;
  layout?: DragLayout | null;
  full: boolean;
  reveal?: boolean;
  /** A keyboard step's scroll, read in the read pass and run in the write pass. */
  scroll?: (() => void) | null;
  message?: string | null | undefined;
  dropped?: boolean;
  stage: Stage;
  /** What each zone's commit signal was at the drop. */
  snapshot: (readonly [ZoneRecord, unknown])[];
  timer?: ReturnType<typeof setTimeout>;
  settle?: SettleRun | undefined;
}

const EMPTY_ZONES: ReadonlyMap<string, HTMLElement> = new Map();

const sameItems = (a: readonly string[], b: readonly string[]): boolean =>
  a === b || (a.length === b.length && a.every((key, i) => key === b[i]));

function sameShallowRecord(a: object | undefined, b: object | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const aRec = a as Record<string, unknown>;
  const bRec = b as Record<string, unknown>;
  const keys = Object.keys(aRec);
  if (keys.length !== Object.keys(bRec).length) return false;
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i]!;
    if (aRec[k] !== bRec[k]) return false;
  }
  return true;
}

function sameZoneConfig(prev: AnyZoneSpec, next: AnyZoneSpec): boolean {
  if (prev === next) return true;
  const prevRec = prev as unknown as Record<string, unknown>;
  const nextRec = next as unknown as Record<string, unknown>;
  const keys = Object.keys(prevRec);
  if (keys.length !== Object.keys(nextRec).length) return false;
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i]!;
    if (k === "items") continue;
    if (k === "entity" || k === "hitSlop") {
      if (!sameShallowRecord(prevRec[k] as object | undefined, nextRec[k] as object | undefined)) return false;
      continue;
    }
    if (prevRec[k] !== nextRec[k]) return false;
  }
  return true;
}

function samePluginList(a: DndPlugins, b: DndPlugins): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** The public drag reason for a pointer tracker cancellation. */
function cancelReasonOf(reason: PointerCancelReason): DragCancelReason {
  return reason === "native" ? "pointercancel" : reason === "tolerance" ? "external" : reason;
}

/** Adds a listener and returns its removal. */
function listen<E extends Event>(target: EventTarget, type: string, listener: (event: E) => void, capture = false): () => void {
  target.addEventListener(type, listener as EventListener, capture);
  return () => target.removeEventListener(type, listener as EventListener, capture);
}

/**
 * @experimental
 * Creates the drag-and-drop coordinator: register zones and items, and it runs pointer and
 * keyboard drags through `dragReducer`, writes sibling shifts and the preview, announces,
 * and calls `onDrop` with a key-based result. One list zone and moves out of the box;
 * `plugins` add the rest.
 */
export function createDnd<const P extends DndPlugins = []>(
  options: DndOptions<OperationsOf<P>, P>,
): Dnd<OperationsOf<P>, ZoneSpecOf<P>> {
  type Op = OperationsOf<P>;
  let opts: DndOptions<Op, DndPlugins> = options;
  let plugins: DndPlugins = [];
  let hooks: DndPlugin<Op> = {};
  let reduce = dragReducer<Op>(opts);
  const doc = options.document ?? (typeof document === "undefined" ? undefined : document);
  const frame = options.frame ?? frameLoopOf(doc);
  const view = doc?.defaultView ?? globalThis;
  const store = createStore<DragState<Op>, DragInput>((state, input) => reduce(state, input), idle);
  const writer = createWriter((options.channel ?? styleChannel)());
  const registry = createRegistry(writer.rect);
  const handles = new Map<string, HTMLElement>();
  /** The key each bound element starts drags of. */
  const bound = new WeakMap<EventTarget, string>();
  let overlayEl: HTMLElement | null = null;
  let tracker: PointerTracker | null = null;
  let region: LiveRegion | null = null;
  let session: Session | null = null;
  let pressed: { readonly key: string; readonly modifiers: Modifiers; readonly at: Point } | null = null;
  let previous: DragState<Op> = idle;
  let disposed = false;

  let configured = false;
  function configure(next: DndOptions<Op, DndPlugins>): void {
    const prevOpts = opts;
    const nextPlugins = next.plugins ?? [];
    const samePlugins = configured && samePluginList(nextPlugins, plugins);
    const sameReducerConfig =
      samePlugins &&
      prevOpts.policy === next.policy &&
      prevOpts.hysteresis === next.hysteresis &&
      prevOpts.rtl === next.rtl;
    opts = next;
    if (!samePlugins) {
      plugins = nextPlugins;
      hooks = Object.assign({}, ...plugins);
    }
    if (!sameReducerConfig) {
      reduce = dragReducer<Op>({ ...next, plugins: plugins as readonly AnyPlugin[] });
    }
    configured = true;
  }
  configure(options);

  const dispatch = (event: DragInput): void => store.dispatch(event);
  const dragging = (): Dragging<Op> | null => {
    const state = store.get();
    return state.phase === "dragging" ? state : null;
  };
  const recordOf = (zoneId: string | undefined): ZoneRecord | undefined => recordIn(registry.zones, zoneId);
  /** A zone's commit signal: what its plugin says, else its items. */
  const commitSignal = (record: ZoneRecord): unknown => hooks.signal?.(record.spec) ?? record.spec.items;
  const changed = (s: Session, state: Dragging | null): void => {
    for (const plugin of plugins) plugin.change?.(s, state);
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
        (!sameSpatialTarget(before.target, next.target) || before.operation !== next.operation || before.layout !== next.layout));
    frame.request();
    const messages = opts.messages ?? defaultMessages;
    if (messages !== false) s.message = announcement(before, next, messages, opts.label ?? String) ?? s.message;
    if (before.phase === "dragging" && next.phase === "dropping" && !s.dropped) {
      s.dropped = true;
      commit();
    }
    changed(s, next.phase === "dragging" ? next : null);
  });

  function canLift(key: string, el: HTMLElement): boolean {
    const item = registry.items.get(key);
    const handle = handles.get(key);
    return dragging() === null && item !== undefined && !item.disabled && (handle === undefined || handle === el);
  }

  /** Makes `el` start drags of `key` by pointer and keyboard. Returns the detach. */
  function bind(el: HTMLElement, key: string): () => void {
    if (opts.messages !== false) region ??= joinLiveRegion(el.ownerDocument);
    // One pointer tracker for every handle. It calls the activation resolver from the
    // pressed handle's own listener, so `currentTarget` names the handle and its key.
    tracker ??= createPointerTracker({
      document: el.ownerDocument,
      activation(event) {
        const handle = event.currentTarget as HTMLElement;
        const key = bound.get(handle);
        if (key === undefined || !canLift(key, handle)) return null;
        pressed = { key, modifiers: modifiersOf(event), at: { x: event.clientX, y: event.clientY } };
        const { activation } = opts;
        return typeof activation === "function" ? activation(event) : activation;
      },
      onSignal(signal) {
        const at = { x: signal.x, y: signal.y };
        if (signal.phase === "activate") {
          // The grab is where the press landed, so the item keeps that point under the
          // pointer; the travel that activated the drag is its first move.
          if (pressed === null) return;
          lift(pressed.key, pressed.at, pressed.modifiers);
          if (session !== null && (at.x !== pressed.at.x || at.y !== pressed.at.y)) {
            session.pointer = at;
            frame.request();
          }
        } else if (signal.phase === "move") {
          if (session === null) return;
          session.pointer = at;
          frame.request();
        } else if (signal.phase !== "press") {
          if (signal.phase === "release") end("drop");
          else end("cancel", cancelReasonOf(signal.reason));
        }
      },
    });
    bound.set(el, key);
    const offKey = listen<KeyboardEvent>(el, "keydown", (event) => {
      if (!isLiftKey(event.key) || !(opts.keyboardActivation?.(event) ?? event.target === el) || !canLift(key, el)) return;
      event.preventDefault();
      lift(key, null, modifiersOf(event));
    });
    const detach = tracker.attach(el);
    return () => {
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
    const layout = registry.layout(null, hooks);
    const rect = writer.rect(item.el);
    const preview = (opts.preview ?? inPlacePreview)(item.el, overlayEl, rect);
    const s: Session = {
      frame,
      state: dragging,
      zones: registry.zones,
      memo: {},
      preview,
      primary: key,
      stops: [],
      base: preview.base?.() ?? rect,
      full: true,
      stage: WAITING,
      snapshot: [],
    };
    session = s;
    dispatch({
      type: "start",
      ids: hooks.ids === undefined ? [key] : [...hooks.ids()],
      primary: key,
      input: at === null ? "keyboard" : "pointer",
      pointer: at ?? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      layout,
      modifiers,
      ...(item.entity === undefined ? {} : { entity: item.entity }),
    });
    if (dragging() === null) return finish();
    const target = item.el.ownerDocument;
    s.stops.push(
      frame.job({ kind: "read", beat: "input", name: "dnd-read", run: read }),
      frame.job({ kind: "compute", beat: "intent", name: "dnd-intent", run: compute }),
      frame.job({ kind: "write", beat: "write", name: "dnd-write", run: write }),
      frame.keepAlive(),
      listen(target, "keydown", keyboard, true),
      listen(target, "keyup", keyboard, true),
      listen(target.defaultView ?? view, "blur", () => end("cancel", "blur")),
      // A resize can rewrap every item; a pointer drag cancels on it, a keyboard drag re-measures.
      listen(target.defaultView ?? view, "resize", touched),
    );
    for (const plugin of plugins) {
      const stop = plugin.lift?.(s, at !== null);
      if (stop !== undefined) s.stops.push(stop);
    }
    frame.request();
  }

  function keyboard(event: KeyboardEvent): void {
    const state = dragging();
    if (state === null) return;
    const nextMods = modifiersOf(event);
    const prevMods = state.modifiers;
    if (
      nextMods.alt !== prevMods.alt ||
      nextMods.ctrl !== prevMods.ctrl ||
      nextMods.meta !== prevMods.meta ||
      nextMods.shift !== prevMods.shift
    ) {
      dispatch({ type: "modifiers", modifiers: nextMods });
    }
    if (event.type !== "keydown" || state.input !== "keyboard") return;
    const zone = state.layout.zones.find((z) => z.id === (state.hit?.zoneId ?? state.source.zoneId));
    const intent = keyboardIntent(event.key, zone?.axis ?? "y", zone?.kind === "tree", opts.rtl === true);
    if (intent === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (intent.type !== "step") {
      if (intent.type === "drop") end("drop");
      else end("cancel", "escape");
      return;
    }
    dispatch({ type: "step", direction: intent.direction });
    if (session !== null) session.reveal = true;
  }

  /** Read pass: zone geometry, the preview base, a reveal's scroll; after a drop, the commit and the settle's reads. */
  function read(): void {
    const s = session;
    if (s === null) return;
    const state = store.get();
    if (state.phase === "dragging") {
      s.layout = registry.layout(state.layout, hooks);
      s.base = s.preview.base?.() ?? writer.rect(s.preview.el);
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

  /** Read pass part of a keyboard step: the scroll that brings the target into view, run in the write pass. */
  function reveal(s: Session, state: Dragging<Op>): void {
    const { hit } = state;
    const record = recordOf(hit?.zoneId);
    const plugged = record && hit?.item && hooks.reveal?.(record.spec, hit.item.index);
    if (plugged) {
      s.reveal = false;
      s.scroll = plugged;
      return;
    }
    const zone = state.layout.zones.find((z) => z.id === hit?.zoneId);
    const placeholder = placeholderOf(state);
    const scroller = record === undefined ? undefined : scrollersOf(record)[0];
    if (zone === undefined || placeholder === null || scroller === undefined) return;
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
    if (s.layout && dragging() !== null) dispatch({ type: "layout", layout: s.layout });
    s.layout = null;
    if (s.pointer) dispatch({ type: "move", pointer: s.pointer });
    s.pointer = null;
  }

  /** Write pass: shifts and preview while dragging; once measured after a drop, the reset and the settle. */
  function write(): void {
    const s = session;
    if (s === null) return;
    const state = store.get();
    if (state.phase === "dragging") {
      const { pointer, source } = state;
      const x = pointer.x - source.grab.x;
      const y = pointer.y - source.grab.y;
      const at = { x: x - s.base.x, y: y - s.base.y };
      if (s.preview.constrain !== undefined) {
        const constrained = s.preview.constrain({ x, y });
        at.x = constrained.x - s.base.x;
        at.y = constrained.y - s.base.y;
      }
      writer.drag(state, registry.items, s.full ? registry.zoneElements() : EMPTY_ZONES, { el: s.preview.el, at }, s.full);
      s.full = false;
      s.scroll?.();
      s.scroll = null;
    } else if (s.stage === MEASURED) {
      s.stage = SETTLING;
      writer.reset();
      if (s.preview.owned) s.preview.el.remove();
      else if (s.preview.el === overlayEl) writer.channel.hide(s.preview.el, true);
      const done = s.settle?.write();
      const settled = (): void => {
        if (session === s) finish();
      };
      if (done === undefined) finish();
      else done.then(settled, settled);
    }
    if (s.message) region?.say(s.message);
    s.message = null;
  }

  /** Ends the active part of the drag. The settle strategy reads painted rects first. */
  function end(type: "drop" | "cancel", reason: DragCancelReason = "external"): void {
    const s = session;
    if (s === null || dragging() === null) return;
    if (s.pointer && type === "drop") dispatch({ type: "move", pointer: s.pointer });
    s.pointer = null;
    const state = dragging()!;
    s.dropped = true;
    if (type === "drop") {
      if (s.reveal) {
        // Flush a same-frame reveal before commit.
        reveal(s, state);
        s.scroll?.();
      }
      dispatch({ type });
    } else dispatch({ type, reason });
    const after = store.get();
    const result = after.phase === "dropping" ? after.result : null;
    if (state.input === "pointer") suppressClick(s.preview.el.ownerDocument);
    s.settle = opts.settle?.({
      state,
      result,
      items: registry.items,
      preview: s.preview.el,
      transform: writer.channel.inverse,
      translate: (el, by) => writer.channel.move(el, by),
      rect: writer.rect,
      frame,
    });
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

  /** Tears the drag down at once: restores styles, removes the clone, undoes plugin lifts, settles. */
  function finish(): void {
    const s = session;
    if (s === null) return;
    session = null;
    s.settle?.cancel?.();
    view.clearTimeout(s.timer);
    changed(s, null);
    for (const stop of s.stops.splice(0)) stop();
    writer.reset();
    if (s.preview.owned) s.preview.el.remove();
    if (dragging() !== null) dispatch({ type: "cancel", reason: "external" });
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
      if (registry.zones.size > 0 && hooks.zoneAt === undefined) throw new Error("createDnd: a second zone needs boardZones()");
      const record: ZoneRecord = {
        spec: spec as AnyZoneSpec,
        el: null,
        dirty: true,
        track: null,
        zone: null,
        inputs: [],
        scrollers: null,
      };
      registry.zones.add(record);
      let detach: (() => void) | null = null;
      return {
        attach(el) {
          detach?.();
          const off = registry.attach(record, el, () => session !== null && frame.request(), hooks);
          detach = off;
          touched();
          return () => {
            off();
            if (detach === off) detach = null;
            touched();
          };
        },
        update(next) {
          const prev = record.spec;
          const nextSpec = next as AnyZoneSpec;
          const before = prev.items;
          const items = nextSpec.items;
          const itemsChanged = before === undefined || items === undefined || before !== items;
          const configChanged = !sameZoneConfig(prev, nextSpec) || hooks.signal?.(prev) !== hooks.signal?.(nextSpec);
          record.spec = nextSpec;
          if (itemsChanged) record.dirty = true;
          if ((itemsChanged || configChanged) && session !== null) {
            session.full = true;
            frame.request();
          }
        },
        dispose() {
          detach?.();
          registry.zones.delete(record);
          touched();
        },
      };
    },
    item(key, el, itemOptions) {
      const record = {
        el,
        disabled: itemOptions?.disabled === true,
        ...(itemOptions?.entity === undefined ? {} : { entity: itemOptions.entity }),
      };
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
    update: configure,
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

// What the sortable list and the sortable board share on the DOM side: one `createDnd`
// coordinator over the rendered zones and rows. The host (a list or board binding) says
// which elements are zones and rows and what the primitive's options mean for the
// engine; this module registers them, keeps them registered as the framework re-renders,
// mirrors the engine's state back to the primitive, and writes the announcements.
//
// The engine paints through `varsChannel`: it writes `--bevelo-drag-x` / `--bevelo-drag-y`
// and `data-drag-hidden`, and the item part's own style consumes them, so a framework
// that re-renders `style` never fights the engine. Internal to the bindings.

import { announcement, defaultMessages } from "@bevelo/dnd/a11y";
import type { DragMessages } from "@bevelo/dnd/a11y";
import { autoscroll, boardZones, createDnd, selection, varsChannel, virtualZones } from "@bevelo/dnd/dom";
import type { Dnd, DndPlugins, DndZone, ItemsShape, PreviewStrategy, SettleStrategy, SourceShape, TreeSpec, ZoneSpecBase } from "@bevelo/dnd/dom";
import type { DragState, DropResult } from "@bevelo/dnd/state";
import type { TrackSource } from "@bevelo/runtime";
import { defaultAutoscroll } from "@bevelo/runtime/geometry";

/** One rendered drop zone: its element, its rows' ids in order (or a virtualizer's source) and its axis. */
export interface SortableZoneInput {
  readonly id: string;
  readonly el: HTMLElement;
  readonly items: readonly string[];
  readonly axis: "x" | "y";
  readonly hitSlop?: ZoneSpecBase["hitSlop"];
  readonly source?: TrackSource | undefined;
  /** Tree projection rules; a present value makes this zone hierarchical. */
  readonly tree?: TreeSpec | undefined;
}

/** The engine settings a host derives from its primitive's options. */
export interface SortableEngineSettings {
  readonly disabled: boolean;
  /** Only a press inside the row's `[data-part="handle"]` starts a pointer drag. */
  readonly handleOnly: boolean;
  readonly activationDistance?: number | undefined;
  readonly activationDelayMs?: number | undefined;
  readonly activationDelayTolerance?: number | undefined;
  readonly autoScroll?: boolean | { readonly threshold?: number; readonly maxSpeed?: number } | undefined;
  /** The selection a lift carries; undefined lifts the pressed row alone. */
  readonly selected?: (() => readonly string[]) | undefined;
  readonly preview: PreviewStrategy;
  readonly settle?: SettleStrategy | undefined;
  readonly commitTimeoutMs: number;
  readonly messages?: Partial<DragMessages> | undefined;
  /** Several zones, so cross-axis arrows step between them. */
  readonly board: boolean;
  /** Mirrors the keyboard's horizontal arrows. */
  readonly rtl?: boolean | undefined;
  /** Extra coordinator plugins the host intentionally pays for, such as tree zones. */
  readonly plugins?: DndPlugins | undefined;
  /** Resolves a row's accessible name in announcements. */
  readonly itemLabel?: ((id: string) => string) | undefined;
  /** Whether one row may start a drag. */
  readonly itemDisabled?: ((id: string) => boolean) | undefined;
  /** Pointer overlap required before hit testing leaves the prior slot, in pixels. */
  readonly hysteresis?: number | undefined;
  /** Keyboard steps past a zone edge continue into the adjacent zone. */
  readonly mainAxisSequence?: boolean | undefined;
  /** What a release outside every zone of a board does. Default "cancel". */
  readonly dropOutside?: "cancel" | "nearest" | undefined;
}

export interface SortableEngineHost {
  /** The element the zones and rows render in. */
  readonly root: HTMLElement;
  /** The rendered zones, in order. */
  zones(): readonly SortableZoneInput[];
  /** The rows of one zone element that belong to this sortable. */
  rows(zone: HTMLElement): readonly HTMLElement[];
  settings(): SortableEngineSettings;
  /** The live region the announcements go to. */
  announcer(): HTMLElement | undefined;
  /** Every engine state change and what it announces, for the primitive's mirror. */
  change(state: DragState<"move">, message: string | undefined): void;
  /** A drop that changes the order; the host commits it. */
  drop(result: DropResult<"move">): void;
}

export interface SortableEngine {
  readonly dnd: Dnd<"move", SortableDndZoneSpec>;
  /** Re-reads the zones, rows and settings. */
  sync(): void;
  cancel(): void;
  dispose(): void;
}

interface Registered {
  readonly el: HTMLElement;
  readonly disabled: boolean;
  readonly off: () => void;
}

type SortableDndZoneSpec = ZoneSpecBase & (ItemsShape | SourceShape) & {
  readonly tree?: TreeSpec;
};

interface ZoneEntry {
  readonly zone: DndZone<SortableDndZoneSpec>;
  el: HTMLElement | null;
  detach: (() => void) | null;
}

/** Writes a message; a region ignores an unchanged text, so a repeat gains a zero-width space. */
function say(live: HTMLElement, message: string): void {
  live.textContent = live.textContent === message ? message + "​" : message;
}

/** Creates the coordinator for a host and registers what it renders now. */
export function createSortableEngine(host: SortableEngineHost): SortableEngine {
  let settings = host.settings();
  let messages: DragMessages = { ...defaultMessages, ...settings.messages };
  const zones = new Map<string, ZoneEntry>();
  const rows = new Map<string, Registered>();
  let previous: DragState<"move"> = { phase: "idle" };
  let roomy: { el: HTMLElement; inline: string } | null = null;
  /** Makes the list a row from elsewhere hovers one row taller, so its own rows stay inside it. */
  const makeRoom = (state: DragState<"move">): void => {
    let target: HTMLElement | null = null;
    let height = 0;
    if (state.phase === "dragging" && settings.board && state.target?.zoneId !== state.source.zoneId) {
      target = zones.get(state.target?.zoneId ?? "")?.el ?? null;
      height = state.source.size.height;
    }
    if (roomy?.el === target || (roomy === null && target === null)) return;
    if (roomy !== null) roomy.el.style.paddingBottom = roomy.inline;
    roomy = null;
    if (target === null) return;
    const { paddingBottom, rowGap } = getComputedStyle(target);
    roomy = { el: target, inline: target.style.paddingBottom };
    target.style.paddingBottom = `${(parseFloat(paddingBottom) || 0) + (parseFloat(rowGap) || 0) + height}px`;
  };

  const pluginsOf = (current: SortableEngineSettings, virtual: boolean): DndPlugins => {
    const list: DndPlugins[number][] = [];
    if (current.board) {
      list.push(
        boardZones({
          outside: current.dropOutside === "nearest" ? "nearest" : "none",
          mainAxisOverflow: current.mainAxisSequence === true ? "sequence" : "clamp",
        }),
      );
    }
    if (virtual) list.push(virtualZones());
    if (current.plugins !== undefined) list.push(...current.plugins);
    if (current.selected !== undefined) list.push(selection(current.selected));
    const scroll = current.autoScroll;
    if (scroll === true || typeof scroll === "object") {
      list.push(autoscroll(typeof scroll === "object" ? { ...defaultAutoscroll, ...scroll } : undefined));
    }
    return list;
  };

  const optionsOf = (current: SortableEngineSettings, virtual: boolean) => ({
    plugins: pluginsOf(current, virtual),
    channel: varsChannel,
    preview: current.preview,
    ...(current.settle === undefined ? {} : { settle: current.settle }),
    commitTimeoutMs: current.commitTimeoutMs,
    ...(current.hysteresis === undefined ? {} : { hysteresis: current.hysteresis }),
    rtl: current.rtl === true,
    messages: false as const,
    activation(event: PointerEvent) {
      const now = settings;
      if (now.disabled || event.defaultPrevented) return null;
      if (now.handleOnly) {
        const target = event.target instanceof Element ? event.target : null;
        const row = event.currentTarget instanceof Element ? event.currentTarget : null;
        const handle = target?.closest('[data-part="handle"]');
        if (handle == null || row === null || !row.contains(handle)) return null;
      }
      return {
        distance: now.activationDistance ?? 4,
        ...(now.activationDelayMs ? { delayMs: now.activationDelayMs } : {}),
        ...(now.activationDelayTolerance === undefined ? {} : { tolerance: now.activationDelayTolerance }),
      };
    },
    onDrop(result: DropResult<"move">) {
      host.drop(result);
    },
  });

  let virtual = host.zones().some((zone) => zone.source !== undefined);
  // The plugin list is conditional at runtime, so TypeScript cannot infer one static
  // plugin tuple. The spec type is still exact: this coordinator accepts either a
  // rendered-items zone or a virtual source zone, never an arbitrary shape.
  const dnd = createDnd(optionsOf(settings, virtual)) as unknown as Dnd<"move", SortableDndZoneSpec>;

  const unsubscribe = dnd.state.subscribe(() => {
    const next = dnd.state.get();
    const before = previous;
    previous = next;
    makeRoom(next);
    const message = announcement(before, next, messages, (key) => settings.itemLabel?.(key) ?? key);
    host.change(next, message);
    const live = message === undefined ? undefined : host.announcer();
    if (live !== undefined && message !== undefined) say(live, message);
  });

  function sync(): void {
    const nextSettings = host.settings();
    const inputs = host.zones();
    const nextVirtual = inputs.some((zone) => zone.source !== undefined);
    if (nextSettings !== settings || nextVirtual !== virtual) {
      settings = nextSettings;
      virtual = nextVirtual;
      messages = { ...defaultMessages, ...settings.messages };
      dnd.update(optionsOf(settings, virtual));
    }
    const seen = new Set<string>();
    for (const input of inputs) {
      seen.add(input.id);
      const treeSpec = input.tree === undefined ? {} : { tree: input.tree };
      const hitSpec = input.hitSlop === undefined ? {} : { hitSlop: input.hitSlop };
      const spec = input.source === undefined
        ? { id: input.id, axis: input.axis, items: input.items, disabled: settings.disabled, ...treeSpec, ...hitSpec }
        : { id: input.id, axis: input.axis, source: input.source, disabled: settings.disabled, ...treeSpec, ...hitSpec };
      let entry = zones.get(input.id);
      if (entry === undefined) {
        entry = { zone: dnd.zone(spec), el: null, detach: null };
        zones.set(input.id, entry);
      } else {
        entry.zone.update(spec);
      }
      if (entry.el !== input.el) {
        entry.detach?.();
        entry.el = input.el;
        entry.detach = entry.zone.attach(input.el);
      }
    }
    for (const [id, entry] of zones) {
      if (seen.has(id)) continue;
      entry.zone.dispose();
      zones.delete(id);
    }
    const present = new Set<string>();
    for (const input of inputs) {
      for (const el of host.rows(input.el)) {
        const id = el.getAttribute("data-id");
        if (id === null || present.has(id)) continue;
        present.add(id);
        const disabled = settings.disabled === true || settings.itemDisabled?.(id) === true;
        const known = rows.get(id);
        if (known !== undefined && known.el === el && known.disabled === disabled) continue;
        known?.off();
        rows.set(id, { el, disabled, off: dnd.item(id, el, { disabled }) });
      }
    }
    for (const [id, known] of rows) {
      if (present.has(id)) continue;
      known.off();
      rows.delete(id);
    }
  }

  sync();
  // A framework may render the rows after the root binds, and a mutation observer reports
  // them a microtask late: a press or a key re-reads the rows first, in the capture phase
  // ahead of the engine's own listeners on the rows.
  const fresh = (): void => {
    if (dnd.state.get().phase === "idle") sync();
  };
  host.root.addEventListener("pointerdown", fresh, true);
  host.root.addEventListener("keydown", fresh, true);

  return {
    dnd,
    sync,
    cancel: () => dnd.cancel(),
    dispose() {
      host.root.removeEventListener("pointerdown", fresh, true);
      host.root.removeEventListener("keydown", fresh, true);
      unsubscribe();
      if (roomy !== null) roomy.el.style.paddingBottom = roomy.inline;
      dnd.dispose();
      for (const entry of zones.values()) entry.detach?.();
      zones.clear();
      rows.clear();
    },
  };
}

/** The item part's style: the engine's translate, and the gap motion while a drag runs. */
export function itemStyle(transition: string | undefined, hidden: boolean): string {
  return "translate: var(--bevelo-drag-x, 0px) var(--bevelo-drag-y, 0px);" +
    (transition === undefined ? "" : " transition: translate " + transition + ";") +
    (hidden ? " visibility: hidden;" : "");
}

/** Whether a key moves the roving tab stop rather than the drag. */
export function isNavigationKey(key: string): boolean {
  return key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight" || key === "Home" || key === "End";
}

/** Whether an element belongs to this root rather than to a sortable nested inside it. */
export function ownedBy(root: HTMLElement, marker: string, element: Element | null): boolean {
  return element !== null && element.closest(marker) === root;
}

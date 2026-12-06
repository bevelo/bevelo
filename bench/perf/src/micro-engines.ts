// Engine micro-benchmarks in Node for motion, canvas, dom, shortcuts, and
// core primitives. Each case runs its operation in measured batches after warmup, folds
// every result into a modulo-1_000_000_007 checksum, and runs a fresh untimed replay of
// the exact same operation sequence: equal checksums prove the timed loop did all work.

import { rankFuzzy } from "@bevelo/core/foundation/text-fuzzy";
import { atom, computed, effect, flush } from "@bevelo/core/signal";
import { calendarPrimitive } from "@bevelo/core/primitives/calendar";
import { createStore } from "@bevelo/runtime/store";
import { addDays, addMonths, compare, formatISODate, fromEpochDay, generateMonthGrid, parseDate, toEpochDay } from "@bevelo/date";
import { runMicro } from "./micro";
import { cubicBezier, mixValue, parseValue, solveSpring, springSegment } from "@bevelo/motion";
import { createGpuBatch, createStructure, markDirty, dirtyBatch, memoryDocument, snapEdge, snapOffset, strokeOutline } from "@bevelo/canvas";
import type { MemoryElement, Rect } from "@bevelo/canvas";
import { orthogonalRoute, stubFor } from "@bevelo/canvas/connector-avoid";
import type { OrthogonalRouteInput } from "@bevelo/canvas/connector-avoid";
import { createRovingFocus } from "@bevelo/dom";
import { createShortcuts } from "@bevelo/shortcuts";
import type { CivilDate } from "@bevelo/date";
import {
  firstEnabled,
  indexOptions,
  lastEnabled,
  moveEnabled,
  resolveActive,
} from "@bevelo/core/primitives/listbox-logic";
import type { ListboxOption } from "@bevelo/core/primitives/listbox-logic";
import {
  numberInputSettings,
  readNumber,
  settleNumber,
  stepNumberInput,
  writeNumber,
} from "@bevelo/core/primitives/number-input-logic";
import {
  calendarSelection,
  calendarWeekdayLabels,
  longDateText,
  selectCalendarDay,
} from "@bevelo/core/primitives/calendar-selection";
import { dateSegmentList } from "@bevelo/core/primitives/date-segments";
import type { DateSegmentValues } from "@bevelo/core/primitives/date-segments";
import {
  QueryClient,
  createManualClock,
  createManualSignal,
  createQueriesWatcher,
  createQueryWatcher,
  keepEqual,
  serializeKey,
} from "@bevelo/query";
import type { QueryKey, QuerySpec } from "@bevelo/query";

export type Bound = "cpu" | "memory";

export interface MicroCase {
  readonly name: string;
  readonly bound: Bound;
  readonly samples: number[];
  readonly units: number[];
  readonly checksum: number;
  readonly expected: number;
}

export interface MicroOptions {
  readonly warmup: number;
  readonly samples: number;
}

type Case = () => (i: number) => number;

const MOD = 1_000_000_007;

function normInt(value: number): number {
  const m = Math.trunc(value) % MOD;
  return m < 0 ? m + MOD : m;
}

function hashFloat(value: number): number {
  if (!Number.isFinite(value)) return 999_983;
  return normInt(Math.round(value * 1_000_000));
}

function hashString(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) {
    h = (h * 31 + text.charCodeAt(i)) % MOD;
  }
  return h;
}

function mixHash(a: number, b: number): number {
  return (a * 131 + b) % MOD;
}

/** Deterministic xorshift32 sequence in [0, scale). */
function draws(seed: number, n: number, scale: number): Int32Array {
  let x = seed;
  return Int32Array.from({ length: n }, () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return Math.floor(((x >>> 0) / 4294967296) * scale);
  });
}

// ---------------------------------------------------------------------------
// Lightweight structural DOM/event stubs for pure Node execution
// ---------------------------------------------------------------------------

interface StubDoc {
  activeElement: StubElement | null;
  addEventListener(type: string, fn: (ev: unknown) => void): void;
  removeEventListener(type: string, fn: (ev: unknown) => void): void;
}

class StubElement {
  readonly tagName: string;
  readonly children: StubElement[] = [];
  readonly isConnected = true;
  parentElement: StubElement | null = null;
  hidden = false;
  ownerDocument: StubDoc;
  private readonly attrs = new Map<string, string>();
  private readonly listeners = new Map<string, Set<(ev: unknown) => void>>();

  constructor(tagName: string, doc: StubDoc) {
    this.tagName = tagName;
    this.ownerDocument = doc;
  }

  appendChild(child: StubElement): StubElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === "hidden") this.hidden = true;
  }

  hasAttribute(name: string): boolean {
    if (name === "hidden" && this.hidden) return true;
    return this.attrs.has(name);
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
    if (name === "hidden") this.hidden = false;
  }

  contains(other: unknown): boolean {
    let cur: unknown = other;
    while (cur instanceof StubElement) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  matches(selector: string): boolean {
    const parts = selector.split(",");
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!.trim();
      const eq = /^\[([a-zA-Z0-9_-]+)="([^"]*)"\]$/.exec(part);
      if (eq !== null) {
        if (this.getAttribute(eq[1]!) === eq[2]) return true;
        continue;
      }
      const bare = /^\[([a-zA-Z0-9_-]+)\]$/.exec(part);
      if (bare !== null && this.hasAttribute(bare[1]!)) return true;
    }
    return false;
  }

  closest(selector: string): StubElement | null {
    let cur: StubElement | null = this;
    while (cur !== null) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(_selector: string): StubElement[] {
    return [];
  }

  addEventListener(type: string, fn: (ev: unknown) => void): void {
    let set = this.listeners.get(type);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (ev: unknown) => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  dispatchKeyDown(event: StubKeyboardEvent): void {
    const set = this.listeners.get("keydown");
    if (set === undefined) return;
    for (const fn of set) fn(event);
  }

  focus(): void {
    this.ownerDocument.activeElement = this;
  }
}

class StubHTMLElement extends StubElement {}

class StubKeyboardEvent {
  readonly type = "keydown";
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly metaKey: boolean;
  readonly isComposing = false;
  readonly repeat = false;
  readonly target: StubElement | null;
  defaultPrevented = false;
  private readonly path: readonly StubElement[];

  constructor(init: {
    key: string;
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    metaKey?: boolean;
    target?: StubElement | null;
    path?: readonly StubElement[];
  }) {
    this.key = init.key;
    this.ctrlKey = init.ctrlKey ?? false;
    this.altKey = init.altKey ?? false;
    this.shiftKey = init.shiftKey ?? false;
    this.metaKey = init.metaKey ?? false;
    this.target = init.target ?? null;
    this.path = init.path ?? (this.target !== null ? [this.target] : []);
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }

  composedPath(): readonly StubElement[] {
    return this.path;
  }
}

function createStubDocument(): StubDoc {
  const docListeners = new Map<string, Set<(ev: unknown) => void>>();
  return {
    activeElement: null,
    addEventListener(type: string, fn: (ev: unknown) => void): void {
      let set = docListeners.get(type);
      if (set === undefined) {
        set = new Set();
        docListeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void): void {
      docListeners.get(type)?.delete(fn);
    },
  };
}

let stubDocInstance: StubDoc | undefined;

function ensureDomStubs(): StubDoc {
  if (stubDocInstance === undefined) {
    stubDocInstance = createStubDocument();
  }
  const g = globalThis as unknown as Record<string, unknown>;
  if (typeof g["Element"] === "undefined") {
    g["Element"] = StubElement;
  }
  if (typeof g["HTMLElement"] === "undefined") {
    g["HTMLElement"] = StubHTMLElement;
  }
  if (typeof g["KeyboardEvent"] === "undefined") {
    g["KeyboardEvent"] = StubKeyboardEvent;
  }
  if (typeof g["document"] === "undefined") {
    g["document"] = stubDocInstance;
  }
  if (typeof g["getComputedStyle"] === "undefined") {
    g["getComputedStyle"] = (el: unknown) => ({
      direction: el instanceof StubElement && el.getAttribute("dir") === "rtl" ? "rtl" : "ltr",
    });
  }
  return stubDocInstance;
}

// ---------------------------------------------------------------------------
// Deterministic inputs & cases
// ---------------------------------------------------------------------------

const rand = draws(1337, 1024, 10_000);

// 1. @bevelo/motion
const SPRING_CONFIGS = Array.from({ length: 16 }, (_, idx) => {
  const mode = idx % 3;
  const stiffness = 120 + (idx % 5) * 60;
  const mass = 1 + (idx % 3) * 0.5;
  const critical = 2 * Math.sqrt(stiffness * mass);
  const damping = mode === 0 ? critical * 0.65 : mode === 1 ? critical : critical * 1.45;
  return {
    stiffness,
    damping,
    mass,
    from: (idx % 4) * 25,
    to: 100 + idx * 10,
    velocity: (idx % 2 === 0 ? 1 : -1) * idx * 15,
  };
});

function motionSolveSpringCase(): Case {
  return () => (i) => {
    const cfg = SPRING_CONFIGS[i & 15]!;
    const sol = solveSpring(cfg);
    const t = ((i % 20) + 1) * 0.04;
    const v = sol.at(t);
    const vel = sol.velocityAt(t);
    const dur = sol.duration();
    return mixHash(mixHash(hashFloat(v), hashFloat(vel)), hashFloat(dur));
  };
}

function motionSpringSampleCase(): Case {
  const solved = SPRING_CONFIGS.map((cfg) => solveSpring(cfg));
  return () => (i) => {
    const sol = solved[i & 15]!;
    const t = ((i % 40) + 1) * 0.025;
    return mixHash(hashFloat(sol.at(t)), hashFloat(sol.velocityAt(t)));
  };
}

const BEZIER_PARAMS: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 1, 1],
  [0.22, 1, 0.36, 1],
  [0.42, 0, 0.58, 1],
  [0.34, 1.56, 0.64, 1],
  [0.25, 0.1, 0.25, 1],
  [0.5, 0.5, 0.5, 0.5],
  [0.16, 1, 0.3, 1],
  [0.7, 0, 0.84, 0],
];

function motionCubicBezierCase(): Case {
  return () => (i) => {
    const p = BEZIER_PARAMS[i & 7]!;
    const ease = cubicBezier(p[0], p[1], p[2], p[3]);
    const t = ((i % 99) + 1) / 100;
    return hashFloat(ease(t));
  };
}

const VALUE_PAIRS: readonly (readonly [number | string, number | string])[] = [
  ["0px", "240px"],
  ["12.5rem", "48rem"],
  ["#1a2b3c", "#ff8844"],
  ["hsl(210, 80%, 55%)", "hsl(340, 70%, 45%)"],
  ["rgba(16, 128, 255, 0.25)", "rgb(240, 60, 40)"],
  ["translate3d(0px, 10px, 0px) scale(1)", "translate3d(120px, -40px, 0px) scale(1.5)"],
  [0, 100],
  ["18deg", "270deg"],
];

function motionValuesCase(): Case {
  return () => (i) => {
    const pair = VALUE_PAIRS[i & 7]!;
    const from = parseValue(pair[0]);
    const to = parseValue(pair[1]);
    const mixed = mixValue(from, to, ((i % 97) + 1) / 100);
    return typeof mixed === "number" ? hashFloat(mixed) : hashString(mixed);
  };
}

function motionSpringSegmentCase(): Case {
  return () => (i) => {
    const seg = springSegment(
      {
        type: "spring",
        stiffness: 180 + (i & 7) * 20,
        damping: 22 + (i & 3) * 4,
        mass: 1,
        restDistance: 0.5,
        restVelocity: 5,
      },
      { from: 0, to: 200, velocity: (i & 15) * 10 },
    );
    const sample = seg.at(((i % 25) + 1) * 16);
    return mixHash(mixHash(hashFloat(seg.durationMs), hashFloat(sample.value)), hashFloat(sample.velocity));
  };
}

// 2. @bevelo/canvas
const ROUTE_INPUTS: OrthogonalRouteInput[] = Array.from({ length: 8 }, (_, layoutIdx) => {
  const area: Rect = { x: 0, y: 0, width: 1000, height: 800 };
  const blocked: Rect[] = [];
  for (let b = 0; b < 14; b += 1) {
    const col = b % 4;
    const row = Math.floor(b / 4);
    blocked.push({
      x: 120 + col * 200 + ((layoutIdx * 17 + b * 11) % 30),
      y: 80 + row * 170 + ((layoutIdx * 13 + b * 7) % 25),
      width: 90,
      height: 70,
    });
  }
  const startBox = blocked[0]!;
  const endBox = blocked[blocked.length - 1]!;
  const sp = { x: startBox.x + startBox.width, y: startBox.y + startBox.height / 2 };
  const ep = { x: endBox.x, y: endBox.y + endBox.height / 2 };
  return {
    area,
    blocked,
    starts: [{ point: sp, heading: "e", stub: stubFor(startBox, sp, "e", 20), own: 0 }],
    ends: [{ point: ep, heading: "w", stub: stubFor(endBox, ep, "w", 20), own: blocked.length - 1 }],
    bendCost: 40,
    maxExpansions: 2000,
  };
});

function canvasOrthogonalRouteCase(): Case {
  return () => (i) => {
    const pts = orthogonalRoute(ROUTE_INPUTS[i & 7]!);
    if (pts === undefined) return 0;
    let h = pts.length;
    for (let k = 0; k < pts.length; k += 1) {
      h = mixHash(h, mixHash(hashFloat(pts[k]!.x), hashFloat(pts[k]!.y)));
    }
    return h;
  };
}

function canvasMemoryDocCase(): Case {
  const initial: MemoryElement[] = Array.from({ length: 500 }, (_, idx) => ({
    id: `el-${idx}`,
    order: String(idx).padStart(4, "0"),
    bounds: {
      x: (idx * 73) % 4000,
      y: (idx * 137) % 4000,
      width: 60 + (idx % 40),
      height: 40 + (idx % 30),
    },
  }));
  return () => {
    const doc = memoryDocument({ elements: initial });
    return (i) => {
      const slot = i % 500;
      const id = `el-${slot}`;
      doc.set(id, "x", rand[i & 1023]! % 3800);
      if ((i & 3) === 0) {
        const rotId = `el-${(slot + 7) % 500}`;
        const prev = doc.get(rotId);
        if (prev !== undefined) {
          doc.delete(rotId);
          doc.insert({ ...prev, bounds: { ...prev.bounds, y: rand[(i + 5) & 1023]! % 3800 } });
        }
      }
      const qx = rand[(i + 1) & 1023]! % 3500;
      const qy = rand[(i + 2) & 1023]! % 3500;
      const visible = doc.list({ x: qx, y: qy, width: 640, height: 480 });
      return mixHash(visible.length, visible[0] !== undefined ? hashString(visible[0].id) : 0);
    };
  };
}

function canvasMemory100kZoomOutCase(): Case {
  const initial: MemoryElement[] = Array.from({ length: 100_000 }, (_, idx) => ({
    id: `n-${idx}`,
    order: String(idx).padStart(6, "0"),
    bounds: {
      x: (idx % 317) * 200,
      y: Math.floor(idx / 317) * 200,
      width: 120,
      height: 80,
    },
  }));
  return () => {
    const doc = memoryDocument({ elements: initial });
    return (i) => {
      const qx = (i % 20) * 2000;
      const qy = (Math.floor(i / 20) % 20) * 2000;
      const found = doc.list({ x: qx, y: qy, width: 12_800, height: 8_000 });
      return normInt(found.length * 131 + (found[0] !== undefined ? hashString(found[0].id) : 0));
    };
  };
}

function canvasMemoryLargeFrameMoveCase(): Case {
  const initial: MemoryElement[] = Array.from({ length: 20_000 }, (_, idx) => ({
    id: `bg-${idx}`,
    order: String(idx).padStart(6, "0"),
    bounds: {
      x: (idx % 200) * 150,
      y: Math.floor(idx / 200) * 150,
      width: 80,
      height: 60,
    },
  }));
  initial.push({
    id: "frame-0",
    order: "z",
    bounds: { x: 0, y: 0, width: 2400, height: 1800 },
  });
  return () => {
    const doc = memoryDocument({ elements: initial });
    return (i) => {
      const x = (i % 100) * 50;
      const y = (i % 80) * 40;
      doc.set("frame-0", "x", x);
      doc.set("frame-0", "y", y);
      const hits = doc.list({ x: x + 10, y: y + 10, width: 1, height: 1 });
      return normInt(hits.length + x);
    };
  };
}

function canvasStructureLeafChurnCase(): Case {
  const initial: MemoryElement[] = Array.from({ length: 20_000 }, (_, idx) => ({
    id: `s-${idx}`,
    order: String(idx).padStart(6, "0"),
    bounds: {
      x: (idx % 200) * 120,
      y: Math.floor(idx / 200) * 120,
      width: 60,
      height: 60,
    },
  }));
  initial.push(
    { id: "f0", order: "000000a", kind: "frame", bounds: { x: 0, y: 0, width: 1000, height: 1000 } },
    { id: "f1", order: "000000b", kind: "frame", bounds: { x: 2000, y: 0, width: 1000, height: 1000 } },
  );
  return () => {
    const base = memoryDocument({ elements: initial });
    const view = createStructure({
      document: base,
      parentField: "parentId",
      containerOf: (el) => (el.kind === "frame" ? "frame" : undefined),
    });
    view.structure.parentOf("f0");
    return (i) => {
      const id = `tmp-${i}`;
      base.insert({
        id,
        order: "zz" + String(i).padStart(6, "0"),
        bounds: { x: i * 10, y: 0, width: 40, height: 40 },
        ...((i & 1) === 0 ? { parentId: "f0" } : {}),
      });
      const count = view.structure.childrenOf("f0").length;
      base.delete(id);
      return normInt(count + (i & 7));
    };
  };
}

const SNAP_TARGETS: readonly Rect[] = Array.from({ length: 24 }, (_, idx) => ({
  x: (idx % 6) * 180 + 20,
  y: Math.floor(idx / 6) * 140 + 20,
  width: 100,
  height: 70,
}));

function canvasSnapCase(): Case {
  const origin: Rect = { x: 250, y: 200, width: 100, height: 70 };
  return () => (i) => {
    const dx = ((rand[i & 1023]! % 600) - 200) * 0.5;
    const dy = ((rand[(i + 3) & 1023]! % 500) - 180) * 0.5;
    const res = snapOffset(origin, dx, dy, SNAP_TARGETS, 8, { grid: 16, spacing: true });
    const edge = snapEdge(origin.x + dx, "x", SNAP_TARGETS, 8, { grid: 16 });
    return mixHash(
      mixHash(hashFloat(res.dx), hashFloat(res.dy)),
      mixHash(res.guides.length, hashFloat(edge.value)),
    );
  };
}

const STROKES = Array.from({ length: 8 }, (_, sIdx) =>
  Array.from({ length: 64 }, (_, pIdx) => ({
    x: pIdx * 8 + Math.sin((pIdx + sIdx) * 0.3) * 12,
    y: Math.cos((pIdx + sIdx) * 0.25) * 40 + pIdx * 3,
    pressure: 0.15 + ((pIdx + sIdx) % 10) * 0.08,
  })),
);

function canvasStrokeOutlineCase(): Case {
  return () => (i) => {
    const poly = strokeOutline(STROKES[i & 7]!, {
      size: 14,
      thinning: 0.6,
      streamline: 0.35,
      taperStart: 20,
      taperEnd: 20,
    });
    const first = poly[0];
    const last = poly[poly.length - 1];
    return mixHash(
      poly.length,
      mixHash(first !== undefined ? hashFloat(first.x) : 0, last !== undefined ? hashFloat(last.y) : 0),
    );
  };
}

const DIRTY_CLIP: Rect = { x: 0, y: 0, width: 1920, height: 1080 };
const DIRTY_RECTS: readonly Rect[] = Array.from({ length: 64 }, (_, idx) => ({
  x: (idx * 97) % 1700,
  y: (idx * 131) % 900,
  width: 60 + (idx % 5) * 40,
  height: 50 + (idx % 4) * 35,
}));

function canvasMarkDirtyCase(): Case {
  return () => {
    let batch = dirtyBatch(DIRTY_CLIP);
    return (i) => {
      if ((i & 7) === 0) batch = dirtyBatch(DIRTY_CLIP);
      batch = markDirty(batch, DIRTY_RECTS[i & 63]!);
      const r0 = batch.rects[0];
      return mixHash(batch.rects.length, r0 !== undefined ? hashFloat(r0.width + r0.height) : 0);
    };
  };
}

// 3. @bevelo/dom
function domRovingCase(): Case {
  return () => {
    const doc = ensureDomStubs();
    const container = new StubHTMLElement("DIV", doc);
    const items: StubHTMLElement[] = [];
    for (let idx = 0; idx < 20; idx += 1) {
      const btn = new StubHTMLElement("BUTTON", doc);
      if (idx % 7 === 3) btn.setAttribute("disabled", "");
      if (idx === 14) btn.hidden = true;
      container.appendChild(btn);
      items.push(btn);
    }
    doc.activeElement = items[0]!;
    const roving = createRovingFocus(container as unknown as HTMLElement, {
      orientation: "horizontal",
      loop: true,
    });
    const keys = ["ArrowRight", "ArrowRight", "ArrowLeft", "End", "Home", "ArrowLeft", "ArrowRight", "Tab"];
    return (i) => {
      const key = keys[i & 7]!;
      const ev = new StubKeyboardEvent({
        key,
        target: doc.activeElement ?? items[0]!,
      });
      container.dispatchKeyDown(ev);
      const activeIdx = doc.activeElement !== null ? items.indexOf(doc.activeElement as StubHTMLElement) : -1;
      if (i === -1) roving.refresh();
      return normInt(activeIdx + (ev.defaultPrevented ? 100 : 0));
    };
  };
}

// 4. @bevelo/shortcuts
function shortcutsHandleCase(): Case {
  return () => {
    const doc = ensureDomStubs();
    const root = new StubHTMLElement("DIV", doc);
    const panel = new StubHTMLElement("DIV", doc);
    const button = new StubHTMLElement("BUTTON", doc);
    root.appendChild(panel);
    panel.appendChild(button);

    const shortcuts = createShortcuts({
      target: doc as unknown as Document,
      platform: "other",
    });
    shortcuts.setScope("editor", true);
    let hits = 0;
    const chords = [
      "mod+k",
      "mod+shift+p",
      "mod+s",
      "alt+1",
      "alt+2",
      "alt+3",
      "alt+4",
      "escape",
      "mod+b",
      "mod+i",
      "mod+z",
      "mod+shift+z",
      "ctrl+enter",
      "alt+up",
      "alt+down",
      "f2",
    ];
    for (let idx = 0; idx < chords.length; idx += 1) {
      shortcuts.register(
        chords[idx]!,
        () => {
          hits += 1;
          return idx === 0 ? false : undefined;
        },
        {
          ...(idx % 3 === 0 ? { scope: "editor" } : {}),
          ...(idx % 2 === 1 ? { element: panel as unknown as Element } : {}),
        },
      );
    }
    const probeEvents = [
      new StubKeyboardEvent({ key: "k", ctrlKey: true, target: button, path: [button, panel, root] }),
      new StubKeyboardEvent({ key: "a", target: button, path: [button, panel, root] }),
      new StubKeyboardEvent({ key: "P", ctrlKey: true, shiftKey: true, target: button, path: [button, panel, root] }),
      new StubKeyboardEvent({ key: "x", target: button, path: [button, panel, root] }),
      new StubKeyboardEvent({ key: "2", altKey: true, target: button, path: [button, panel, root] }),
      new StubKeyboardEvent({ key: "Escape", target: button, path: [button, panel, root] }),
      new StubKeyboardEvent({ key: "j", ctrlKey: true, target: button, path: [button, panel, root] }),
      new StubKeyboardEvent({ key: "F2", target: button, path: [button, panel, root] }),
    ];
    return (i) => {
      const ev = probeEvents[i & 7]!;
      ev.defaultPrevented = false;
      const handled = shortcuts.handle(ev as unknown as KeyboardEvent);
      return mixHash(handled ? 1 : 0, hits);
    };
  };
}

const CIVIL_DATES: readonly CivilDate[] = Array.from({ length: 16 }, (_, idx) => ({
  year: 2024 + (idx % 3),
  month: ((idx * 3) % 12) + 1,
  day: ((idx * 5) % 27) + 1,
}));

// 5. @bevelo/core/primitives
const LISTBOX_OPTIONS: readonly ListboxOption[] = Array.from({ length: 100 }, (_, idx) => ({
  value: `opt-${idx}`,
  label: `Option ${idx}`,
  disabled: idx % 7 === 0,
}));
const LISTBOX_ENTRIES = indexOptions(LISTBOX_OPTIONS);

function coreListboxCase(): Case {
  const steps: readonly (number | "first" | "last")[] = [1, -1, 5, -5, "first", "last", 1, -1];
  return () => (i) => {
    const first = firstEnabled(LISTBOX_ENTRIES) ?? -1;
    const last = lastEnabled(LISTBOX_ENTRIES) ?? -1;
    const active = resolveActive(LISTBOX_ENTRIES, `opt-${i % 100}`) ?? -1;
    const moved = moveEnabled(LISTBOX_ENTRIES, active >= 0 ? active : undefined, steps[i & 7]!) ?? -1;
    return normInt(first + last * 7 + active * 31 + moved * 131);
  };
}

const NUMBER_SETTINGS = numberInputSettings({ min: 0, max: 10_000, step: 0.25 });
const NUMBER_TEXTS = ["$1,234.50", "987,25 €", "42", "5 678,75 €", "12.5", "9999.9", "$0.75", "invalid"];
const LOCALES = ["en-US", "de-DE", "fr-FR", "en-GB"] as const;
const CURRENCY_FORMAT: Intl.NumberFormatOptions = { style: "currency", currency: "USD" };

function coreNumberInputCase(): Case {
  return () => (i) => {
    const locale = LOCALES[i & 3]!;
    const read = readNumber(NUMBER_TEXTS[i & 7]!, locale, CURRENCY_FORMAT) ?? 0;
    const settled = settleNumber(read + (i % 50) * 0.13, NUMBER_SETTINGS);
    const stepped = stepNumberInput(settled, (i & 1) === 0 ? 1 : -1, NUMBER_SETTINGS);
    const formatted = writeNumber(stepped, locale, CURRENCY_FORMAT, 0.25);
    return mixHash(hashFloat(stepped), hashString(formatted));
  };
}

const SEG_VALUES: DateSegmentValues = { year: 2025, month: 10, day: 18, hour: 14, minute: 30, second: null };

function coreCalendarDateSegmentsCase(): Case {
  const selection = calendarSelection(["2025-10-10", "2025-10-20"], "range");
  const rules = { mode: "range" as const, minDays: 2, maxDays: 30 };
  return () => (i) => {
    const locale = LOCALES[i & 3]!;
    const date = CIVIL_DATES[i & 15]!;
    const weekdays = calendarWeekdayLabels(locale, i % 7, "short");
    const longText = longDateText(date, locale);
    const segments = dateSegmentList(SEG_VALUES, { locale, granularity: "minute", hour12: (i & 1) === 0 });
    const picked = selectCalendarDay(selection, date, rules);
    const firstDay = weekdays[0]?.label ?? "";
    const firstSeg = segments[0]?.text ?? "";
    const pickedVal = picked === undefined ? "" : Array.isArray(picked.value) ? picked.value.join(",") : String(picked.value ?? "");
    return mixHash(
      mixHash(hashString(firstDay), hashString(longText)),
      mixHash(hashString(firstSeg), hashString(pickedVal)),
    );
  };
}


// 7. Stage packages: date, runtime store, core signal and fuzzy text, and a calendar key scan.
function dateArithmeticCase(): Case {
  return () => (i) => {
    const date = CIVIL_DATES[i & 15]!;
    const moved = addDays(addMonths(date, (i % 25) - 12), (i % 401) - 200);
    const epoch = toEpochDay(moved);
    const back = fromEpochDay(epoch + (i & 31));
    const grid = (i & 15) === 0 ? generateMonthGrid({ month: moved, weekStartsOn: (i % 7) as 0 }).length : 0;
    const parsed = parseDate(formatISODate(back));
    return mixHash(normInt(epoch + compare(moved, back) * 3 + grid), parsed === undefined ? 0 : parsed.day);
  };
}

function runtimeStoreCase(): Case {
  return () => {
    const store = createStore((state: { n: number }, event: number) => (event === 0 ? state : { n: state.n + event }), { n: 0 });
    let heard = 0;
    for (let k = 0; k < 8; k += 1) store.subscribe(() => { heard += 1; });
    return (i) => {
      store.dispatch(i % 5);
      return normInt(store.get().n + heard);
    };
  };
}

function coreSignalCase(): Case {
  return () => {
    const source = atom(0);
    const left = computed(() => source() * 2);
    const right = computed(() => source() + 1);
    const sum = computed(() => left() + right());
    let seen = 0;
    effect(() => {
      seen = sum();
    });
    return (i) => {
      source.set(i % 1000);
      flush();
      return normInt(seen);
    };
  };
}

const FUZZY_LABELS = Array.from({ length: 500 }, (_, idx) => `Option ${idx} ${["alpha", "beta", "gamma", "delta", "epsilon"][idx % 5]} item`);
const FUZZY_QUERIES = ["opt 4", "gamma", "ita", "de 12", "eps item", "xyz", "beta 3", "o"];

function coreFuzzyCase(): Case {
  return () => (i) => {
    const hits = rankFuzzy(FUZZY_LABELS, FUZZY_QUERIES[i & 7]!, (label) => label);
    return mixHash(hits.length, hits.length === 0 ? 0 : hashString(hits[0]!.item));
  };
}

function coreCalendarKeyCase(): Case {
  // Every day blocked inside a ten-year min..max: an arrow key scans the whole range.
  const min: CivilDate = { year: 2020, month: 1, day: 1 };
  const max: CivilDate = { year: 2029, month: 12, day: 31 };
  return () => (i) => {
    const calendar = calendarPrimitive({
      month: { year: 2024, month: 1 + (i % 12), day: 1 },
      today: { year: 2024, month: 1, day: 10 },
      min,
      max,
      isDateDisabled: (date: CivilDate) => date.day !== 31 || date.month !== 12 || date.year !== 2029 - (i & 1),
    } as never) as unknown as { api: { handleKey(key: string): boolean }; dispose(): void };
    const handled = calendar.api.handleKey(i & 2 ? "ArrowRight" : "ArrowLeft");
    calendar.dispose();
    return handled ? 1 : 0;
  };
}

const QUERY_BENCH_KEYS: readonly QueryKey[] = Array.from({ length: 16 }, (_, idx) =>
  idx % 2 === 0
    ? ["users", idx, true]
    : ["posts", { page: idx, sort: "asc", filter: idx & 3 }],
);

function querySerializeKeyCase(): Case {
  return () => (i) => hashString(serializeKey(QUERY_BENCH_KEYS[i & 15]!));
}

function queryWatcherUpdateCase(): Case {
  return () => {
    const clock = createManualClock(1_000);
    const online = createManualSignal(true);
    const focus = createManualSignal(true);
    const client = new QueryClient({ clock, online, focus });
    const queryFn = () => ({ count: 42 });
    client.setQueryData(["item", 1], { count: 42 }, { updatedAt: 1_000 });
    const watcher = createQueryWatcher(client, {
      queryKey: ["item", 1],
      queryFn,
      staleTime: 60_000,
    });
    watcher.subscribe(() => undefined);
    return (i) => {
      watcher.update({ queryKey: ["item", 1], queryFn, staleTime: 60_000 });
      const snap = watcher.track(watcher.get());
      const val = (snap.data as { readonly count: number } | undefined)?.count ?? 0;
      return normInt(val + (snap.isSuccess ? 1 : 0) + (i & 1));
    };
  };
}

function queryQueriesWatcherUpdateCase(): Case {
  return () => {
    const clock = createManualClock(1_000);
    const online = createManualSignal(true);
    const focus = createManualSignal(true);
    const client = new QueryClient({ clock, online, focus });
    const queryFn = () => ({ v: 1 });
    for (let k = 0; k < 50; k += 1) {
      client.setQueryData(["row", k], { v: k + 1 }, { updatedAt: 1_000 });
    }
    const buildSpecs = (): QuerySpec<unknown, unknown, unknown, QueryKey>[] =>
      Array.from({ length: 50 }, (_, k) => ({
        queryKey: ["row", k] as const,
        queryFn,
        staleTime: 60_000,
      }));
    const watcher = createQueriesWatcher(client, buildSpecs());
    watcher.subscribe(() => undefined);
    return () => {
      watcher.update(buildSpecs());
      const res = watcher.get();
      return normInt(res.length + ((res[49]?.data as { readonly v: number } | undefined)?.v ?? 0));
    };
  };
}

function queryInvalidateCase(): Case {
  return () => {
    const clock = createManualClock(1_000);
    const client = new QueryClient({ clock });
    for (let g = 0; g < 50; g += 1) {
      const root = `group-${g}`;
      for (let m = 0; m < 20; m += 1) {
        client.setQueryData([root, m], m + 1, { updatedAt: 1_000 });
      }
    }
    const roots = Array.from({ length: 50 }, (_, g) => `group-${g}`);
    return (i) => {
      const root = roots[i % 50]!;
      void client.invalidateQueries({ queryKey: [root] });
      return client.getQueryState([root, 0])?.invalidated ? 1 : 0;
    };
  };
}

function queryOnFocusCase(): Case {
  return () => {
    const clock = createManualClock(1_000);
    const online = createManualSignal(true);
    const focus = createManualSignal(true);
    const client = new QueryClient({ clock, online, focus });
    const queryFn = () => 1;
    for (let k = 0; k < 1_000; k += 1) {
      client.setQueryData(["item", k], k, { updatedAt: 1_000 });
    }
    for (let k = 0; k < 5; k += 1) {
      const w = createQueryWatcher(client, { queryKey: ["item", k], queryFn, staleTime: 60_000 });
      w.subscribe(() => undefined);
    }
    const cache = client.getQueryCache();
    return (i) => {
      cache.onFocus();
      return normInt(cache.fetchingCount + 5 + (i & 1));
    };
  };
}

function queryKeepEqualCase(): Case {
  const prev = {
    items: Array.from({ length: 50 }, (_, idx) => ({ id: idx, name: `n${idx}`, active: (idx & 1) === 0 })),
    meta: { page: 1, total: 50 },
  };
  const nextTemplates = Array.from({ length: 8 }, (_, variant) => ({
    items: Array.from({ length: 50 }, (_, idx) =>
      idx === 0
        ? { id: 0, name: `n${variant}`, active: true }
        : { id: idx, name: `n${idx}`, active: (idx & 1) === 0 },
    ),
    meta: { page: 1, total: 50 },
  }));
  return () => (i) => {
    const out = keepEqual(prev, nextTemplates[i & 7]!);
    return normInt(out.items[0]!.name.charCodeAt(1) + (out.items[1] === prev.items[1] ? 10 : 0));
  };
}

function canvasGpuBatch100kCase(): Case {
  return () => {
    const batch = createGpuBatch(100_000);
    return (i) => {
      batch.clear();
      for (let n = 0; n < 100_000; n += 1) {
        const x = (n % 500) * 40 + (i & 7);
        const y = Math.floor(n / 500) * 30;
        batch.rect(x, y, 32, 22, "#2563eb", "#0f172a", 1, 4);
      }
      return normInt(batch.count + Math.trunc(batch.data[0]!));
    };
  };
}

const cases: readonly (readonly [name: string, batch: number, make: Case, bound?: Bound])[] = [
  ["motion: solveSpring + duration", 4000, motionSolveSpringCase()],
  ["motion: spring.at + velocityAt", 80_000, motionSpringSampleCase()],
  ["motion: cubicBezier + solveBezierX", 20_000, motionCubicBezierCase()],
  ["motion: parseValue + mixValue", 8000, motionValuesCase()],
  ["motion: springSegment + settleSeconds", 2500, motionSpringSegmentCase()],
  ["canvas: orthogonalRoute (sparse A*)", 500, canvasOrthogonalRouteCase()],
  ["canvas: memoryDocument (500 els)", 800, canvasMemoryDocCase(), "memory"],
  ["canvas: memoryDocument 100k zoomed-out query", 20, canvasMemory100kZoomOutCase(), "memory"],
  ["canvas: memoryDocument 100k large-frame move", 400, canvasMemoryLargeFrameMoveCase(), "memory"],
  ["canvas: structure 20k leaf insert+delete", 10, canvasStructureLeafChurnCase(), "memory"],
  ["canvas: gpuBatch encode 100k rects", 10, canvasGpuBatch100kCase(), "memory"],
  ["canvas: snapOffset + snapEdge", 4000, canvasSnapCase()],
  ["canvas: strokeOutline (64 pts)", 2000, canvasStrokeOutlineCase()],
  ["canvas: markDirty batch", 40_000, canvasMarkDirtyCase()],
  ["dom: createRovingFocus keydown", 8000, domRovingCase()],
  ["shortcuts: createShortcuts.handle", 16_000, shortcutsHandleCase()],
  ["core: listbox-logic (100 options)", 10_000, coreListboxCase()],
  ["core: number-input-logic (Intl)", 4000, coreNumberInputCase()],
  ["core: calendar + date-segments (Intl)", 800, coreCalendarDateSegmentsCase()],
  ["core: calendar arrow over a blocked decade", 20, coreCalendarKeyCase()],
  ["core: signal diamond update", 40_000, coreSignalCase()],
  ["core: rankFuzzy (500 labels)", 400, coreFuzzyCase()],
  ["date: arithmetic + grid + parse", 20_000, dateArithmeticCase()],
  ["runtime: createStore dispatch", 100_000, runtimeStoreCase()],
  ["query: serializeKey (primitive + object)", 40_000, querySerializeKeyCase()],
  ["query: watcher.update + track (no-op)", 20_000, queryWatcherUpdateCase()],
  ["query: queriesWatcher.update (50 queries)", 400, queryQueriesWatcherUpdateCase()],
  ["query: invalidateQueries (1k cache, 20 hits)", 400, queryInvalidateCase()],
  ["query: onFocus (1k dormant + 5 active)", 2000, queryOnFocusCase()],
  ["query: keepEqual (50-item payload)", 4000, queryKeepEqualCase()],
];

/** Cache-resident workload used to normalize batch timings against host CPU load. */
function cpuUnit(): number {
  const t0 = performance.now();
  let sink = 0;
  for (let round = 0; round < 2; round += 1) {
    const numbers = Array.from({ length: 20000 }, (_, i) => (i * 7919 + round) % 10007);
    numbers.sort((a, b) => a - b);
    const map = new Map<number, number>();
    for (const n of numbers) map.set(n, (map.get(n) ?? 0) + 1);
    sink += map.size + numbers[round]!;
  }
  if (sink < 0) throw new Error("unreachable");
  return performance.now() - t0;
}

export function runMicroEngines({ warmup, samples, only }: MicroOptions & { readonly only?: string }): MicroCase[] {
  const selected = only === undefined ? cases : cases.filter(([name]) => name === only);
  const engineCases = selected.map(([name, batch, make, bound = "cpu"]) => {
    const op = make();
    const measured: number[] = [];
    const units: number[] = [];
    let checksum = 0;
    let i = 0;
    for (let b = 0; b < warmup + samples; b += 1) {
      const t0 = performance.now();
      for (let n = 0; n < batch; n += 1) checksum = (checksum + op(i++)) % MOD;
      const ms = performance.now() - t0;
      const unit = cpuUnit();
      if (b >= warmup) {
        measured.push((ms * 1e6) / batch);
        units.push(unit);
      }
    }
    const replay = make();
    let expected = 0;
    for (let k = 0; k < i; k += 1) expected = (expected + replay(k)) % MOD;
    return { name, bound, samples: measured, units, checksum, expected };
  });
  const prefix = (name: string): string => (name.startsWith("dragReducer") ? "dnd: " : "virtual: ") + name;
  if (only !== undefined && !only.startsWith("dnd: ") && !only.startsWith("virtual: ")) return engineCases;
  const micro = runMicro({ warmup, samples }).map((c) => ({ ...c, name: prefix(c.name) }));
  return [...engineCases, ...(only === undefined ? micro : micro.filter((c) => c.name === only))];
}

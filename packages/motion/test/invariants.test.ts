import { describe, expect, it } from "vite-plus/test";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import {
  cubicBezier,
  easeEmphasis,
  easeEnter,
  easeExit,
  easeIn,
  easeInOut,
  easeInOutCubic,
  easeMove,
  easeOut,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  easeOutQuint,
  easePop,
  linear,
  linearEasing,
  type Easing,
} from "../src/easing";
import { morphPath } from "../src/pure/path";
import {
  presenceGroupStep,
  presenceStep,
  type PresenceEvent,
  type PresenceGroupEvent,
  type PresenceGroupState,
  type PresenceMode,
  type PresenceState,
} from "../src/pure/presence";
import { mixValue, parseValue } from "../src/pure/values";
import { solveSpring, springFromDuration } from "../src/spring";

const PRESENCE_STATES: readonly PresenceState[] = ["closed", "entering", "open", "exiting"];
const PRESENCE_EVENTS: readonly PresenceEvent[] = [
  { type: "show" },
  { type: "hide" },
  { type: "settled", phase: "entering" },
  { type: "settled", phase: "exiting" },
];

const GROUP_KEY_SUBSETS: readonly (readonly string[])[] = [
  [],
  ["a"],
  ["b"],
  ["c"],
  ["a", "b"],
  ["a", "c"],
  ["b", "c"],
  ["a", "b", "c"],
  ["b", "a"],
  ["c", "a", "b"],
];

const GROUP_ACTIONS: readonly PresenceGroupEvent[] = [
  ...GROUP_KEY_SUBSETS.map((keys): PresenceGroupEvent => ({ type: "sync", keys })),
  { type: "settled", key: "a", phase: "entering" },
  { type: "settled", key: "a", phase: "exiting" },
  { type: "settled", key: "b", phase: "entering" },
  { type: "settled", key: "b", phase: "exiting" },
  { type: "settled", key: "c", phase: "entering" },
  { type: "settled", key: "c", phase: "exiting" },
];

describe("presence state machine bounded model checking", () => {
  it("explores presenceStep and proves transition invariants", () => {
    const result = exploreModel<PresenceState, PresenceEvent>({
      initial: () => "closed",
      key: (state) => state,
      actions: () => PRESENCE_EVENTS,
      step: (state, action) => presenceStep(state, action),
      maxDepth: 8,
      maxStates: 32,
      invariants: [
        {
          name: "valid-state",
          check: (state) => PRESENCE_STATES.includes(state) || `unexpected state ${String(state)}`,
        },
        {
          name: "settled-only-advances-matching-phase",
          check: (state, prev, action) => {
            if (prev === undefined || action === undefined || action.type !== "settled") return true;
            if (prev !== action.phase) {
              return state === prev || `stale settled(${action.phase}) changed ${prev} -> ${state}`;
            }
            const expected = action.phase === "entering" ? "open" : "closed";
            return state === expected || `expected ${expected}, got ${state}`;
          },
        },
        {
          name: "closed-never-enters-exiting-directly",
          check: (state, prev) =>
            !(prev === "closed" && state === "exiting") || "closed transitioned directly to exiting",
        },
        {
          name: "open-never-enters-entering-directly",
          check: (state, prev) =>
            !(prev === "open" && state === "entering") || "open transitioned directly to entering",
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBe(4);
    }
  });

  for (const mode of ["sync", "wait", "popLayout"] as const satisfies readonly PresenceMode[]) {
    it(`explores presenceGroupStep in "${mode}" mode across 3 keys`, () => {
      const result = exploreModel<PresenceGroupState, PresenceGroupEvent>({
        initial: () => ({ mode, entries: [] }),
        key: (state) => `${state.mode}|${state.entries.map((e) => `${e.key}:${e.state}`).join(",")}`,
        actions: () => GROUP_ACTIONS,
        step: (state, action) => presenceGroupStep(state, action),
        maxDepth: 5,
        maxStates: 4500,
        invariants: [
          {
            name: "no-duplicate-keys",
            check: (state) => {
              const keys = state.entries.map((entry) => entry.key);
              return new Set(keys).size === keys.length || `duplicate keys in ${keys.join(",")}`;
            },
          },
          {
            name: "no-closed-outside-wait",
            check: (state) => {
              if (state.mode === "wait") return true;
              return (
                state.entries.every((entry) => entry.state !== "closed") ||
                "closed entry appeared outside wait mode"
              );
            },
          },
          {
            name: "wanted-keys-present-after-sync",
            check: (state, _prev, action) => {
              if (action?.type !== "sync") return true;
              const present = new Set(state.entries.map((entry) => entry.key));
              for (const wanted of action.keys) {
                if (!present.has(wanted)) return `wanted key "${wanted}" missing after sync`;
              }
              return true;
            },
          },
          {
            name: "wait-holds-new-keys-while-exiting",
            check: (state, prev, action) => {
              if (state.mode !== "wait" || prev === undefined || action === undefined) return true;
              const hasExiting = state.entries.some((entry) => entry.state === "exiting");
              if (!hasExiting) return true;
              const prevByKey = new Map(prev.entries.map((entry) => [entry.key, entry.state]));
              for (const entry of state.entries) {
                const priorState = prevByKey.get(entry.key);
                const wasAbsentOrClosed = priorState === undefined || priorState === "closed";
                if (wasAbsentOrClosed && entry.state === "entering") {
                  return `new/held key "${entry.key}" started entering while another entry is exiting`;
                }
              }
              return true;
            },
          },
          {
            name: "settled-exiting-removes-and-releases-wait-held",
            check: (state, prev, action) => {
              if (prev === undefined || action?.type !== "settled") return true;
              const prevEntry = prev.entries.find((entry) => entry.key === action.key);
              if (prevEntry === undefined || prevEntry.state !== action.phase) {
                return state === prev || `stale settled changed group state`;
              }
              if (action.phase === "exiting") {
                if (state.entries.some((entry) => entry.key === action.key)) {
                  return `settled exiting key "${action.key}" was not removed`;
                }
                if (state.mode === "wait" && !state.entries.some((entry) => entry.state === "exiting")) {
                  for (const prior of prev.entries) {
                    if (prior.state !== "closed") continue;
                    const now = state.entries.find((entry) => entry.key === prior.key);
                    if (now?.state !== "entering") {
                      return `wait-held key "${prior.key}" did not transition to entering after final exit`;
                    }
                  }
                }
              }
              return true;
            },
          },
          {
            name: "exiting-entries-keep-anchor-order",
            check: (state, prev, action) => {
              if (prev === undefined || action?.type !== "sync") return true;
              const wanted = new Set(action.keys);
              const nextIndex = new Map(state.entries.map((entry, idx) => [entry.key, idx]));
              let anchor: string | null = null;
              let lastExitingIndex = -1;
              for (const entry of prev.entries) {
                if (wanted.has(entry.key)) {
                  anchor = entry.key;
                  lastExitingIndex = nextIndex.get(anchor) ?? -1;
                  continue;
                }
                if (entry.state === "closed") continue;
                const idx = nextIndex.get(entry.key);
                if (idx === undefined) return `exiting key "${entry.key}" disappeared during sync`;
                if (anchor !== null) {
                  const anchorIdx = nextIndex.get(anchor)!;
                  if (idx <= anchorIdx) {
                    return `exiting key "${entry.key}" jumped before anchor "${anchor}"`;
                  }
                }
                if (idx <= lastExitingIndex) {
                  return `exiting key "${entry.key}" lost relative anchor order`;
                }
                lastExitingIndex = idx;
              }
              return true;
            },
          },
        ],
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.statesExplored).toBeGreaterThan(10);
      }
    });
  }
});

describe("spring invariants", () => {
  it("satisfies initial conditions, negative-time clamping, and finite settling", () => {
    const springArb = gen.record({
      stiffness: gen.float(10, 1200),
      damping: gen.float(1, 160),
      mass: gen.float(0.25, 5),
      from: gen.float(-500, 500),
      to: gen.float(-500, 500),
      velocity: gen.float(-400, 400),
      epsilon: gen.pick([0.05, 0.01, 0.001, 0.0005]),
    });

    forall(
      springArb,
      ({ stiffness, damping, mass, from, to, velocity, epsilon }) => {
        const sol = solveSpring({ stiffness, damping, mass, from, to, velocity });
        if (sol.at(0) !== from) return false;
        if (sol.at(-1.25) !== from) return false;
        const v0 = sol.velocityAt(0);
        if (Math.abs(v0 - velocity) > 1e-6 * Math.max(1, Math.abs(velocity))) return false;
        if (Math.abs(sol.velocityAt(-0.5) - v0) > 1e-12) return false;

        const dur = sol.duration(epsilon);
        if (!Number.isFinite(dur) || dur < 0) return false;
        if (sol.duration(epsilon) !== dur) return false;
        if (Math.abs(sol.at(dur) - to) > epsilon + 1e-12) return false;
        if (Math.abs(sol.velocityAt(dur)) > epsilon + 1e-12) return false;
        return true;
      },
      { runs: 150, seed: 0x5101 },
    );
  });

  it("springFromDuration always yields positive finite physical parameters", () => {
    forall(
      gen.record({
        durationMs: gen.float(40, 2500),
        bounce: gen.float(-0.5, 1.5),
      }),
      ({ durationMs, bounce }) => {
        const cfg = springFromDuration(durationMs, bounce);
        return (
          Number.isFinite(cfg.stiffness) &&
          cfg.stiffness > 0 &&
          Number.isFinite(cfg.damping) &&
          cfg.damping > 0 &&
          cfg.mass === 1
        );
      },
      { runs: 80, seed: 0x5102 },
    );
  });
});

describe("easing invariants", () => {
  it("keeps named monotone easings bounded and non-decreasing on [0, 1]", () => {
    const monotoneEasings: readonly Easing[] = [
      linear,
      easeIn,
      easeOut,
      easeInOut,
      easeOutCubic,
      easeInOutCubic,
      easeOutQuint,
      easeOutExpo,
      easeEnter,
      easeExit,
      easeMove,
      easeEmphasis,
    ];
    forall(
      gen.record({
        easingIdx: gen.int(0, monotoneEasings.length - 1),
        a: gen.float(0, 1),
        b: gen.float(0, 1),
      }),
      ({ easingIdx, a, b }) => {
        const easing = monotoneEasings[easingIdx]!;
        if (easing(0) !== 0 || easing(1) !== 1) return false;
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const yLo = easing(lo);
        const yHi = easing(hi);
        return (
          Number.isFinite(yLo) &&
          Number.isFinite(yHi) &&
          yLo >= -1e-12 &&
          yHi <= 1 + 1e-12 &&
          yLo <= yHi + 1e-9
        );
      },
      { runs: 200, seed: 0xea51 },
    );

    expect(easeOutBack(0)).toBe(0);
    expect(easeOutBack(1)).toBe(1);
    expect(easePop(0)).toBe(0);
    expect(easePop(1)).toBe(1);
  });

  it("cubicBezier preserves exact endpoints, finite output, and monotonicity when y in [0, 1]", () => {
    forall(
      gen.record({
        x1: gen.float(0, 1),
        y1: gen.float(-2, 3),
        x2: gen.float(0, 1),
        y2: gen.float(-2, 3),
        p: gen.float(0, 1),
      }),
      ({ x1, y1, x2, y2, p }) => {
        const ease = cubicBezier(x1, y1, x2, y2);
        return (
          ease(0) === 0 &&
          ease(1) === 1 &&
          ease(-0.5) === 0 &&
          ease(1.5) === 1 &&
          Number.isFinite(ease(p))
        );
      },
      { runs: 200, seed: 0xea52 },
    );

    forall(
      gen.record({
        x1: gen.float(0, 1),
        y1: gen.float(0, 1),
        x2: gen.float(0, 1),
        y2: gen.float(0, 1),
        t1: gen.float(0, 1),
        t2: gen.float(0, 1),
      }),
      ({ x1, y1, x2, y2, t1, t2 }) => {
        const ease = cubicBezier(x1, y1, x2, y2);
        const lo = Math.min(t1, t2);
        const hi = Math.max(t1, t2);
        const yLo = ease(lo);
        const yHi = ease(hi);
        return yLo >= -1e-9 && yHi <= 1 + 1e-9 && yLo <= yHi + 1e-6;
      },
      { runs: 200, seed: 0xea53 },
    );
  });

  it("linearEasing pins endpoints and stays inside stop bounds", () => {
    forall(
      gen.record({
        stops: gen.array(gen.float(-100, 100), 2, 10),
        p: gen.float(0, 1),
      }),
      ({ stops, p }) => {
        const ease = linearEasing(...stops);
        const min = Math.min(...stops);
        const max = Math.max(...stops);
        const val = ease(p);
        return (
          ease(-1) === stops[0] &&
          ease(0) === stops[0] &&
          ease(1) === stops[stops.length - 1] &&
          ease(2) === stops[stops.length - 1] &&
          val >= min - 1e-9 &&
          val <= max + 1e-9
        );
      },
      { runs: 150, seed: 0xea54 },
    );
  });
});

describe("values invariants", () => {
  const units = ["px", "rem", "em", "%", "deg", "turn", "vh", "vw"] as const;

  it("parses numbers, units, colors, and complex strings without throwing", () => {
    forall(
      gen.record({
        a: gen.float(-500, 500),
        b: gen.float(-500, 500),
        unitA: gen.pick(units),
        unitB: gen.pick(units),
        t: gen.float(0, 1),
      }),
      ({ a, b, unitA, unitB, t }) => {
        const va = Math.round(a * 100) / 100;
        const vb = Math.round(b * 100) / 100;
        const pa = parseValue(`${va}${unitA}`);
        const pb = parseValue(`${vb}${unitB}`);
        if (pa.kind !== "unit" || pb.kind !== "unit") return false;
        if (mixValue(pa, pb, 1) !== `${vb}${unitB}`) return false;
        if (unitA !== unitB) {
          return mixValue(pa, pb, t) === `${vb}${unitB}`;
        }
        const mixed = mixValue(pa, pb, t);
        return typeof mixed === "string" && mixed.endsWith(unitB);
      },
      { runs: 150, seed: 0x7a11 },
    );
  });

  it("parses rgb, hsl, and hex colors into valid rgba channels and lands on target", () => {
    forall(
      gen.record({
        r: gen.int(0, 255),
        g: gen.int(0, 255),
        b: gen.int(0, 255),
        h: gen.int(0, 360),
        s: gen.int(0, 100),
        l: gen.int(0, 100),
        t: gen.float(0, 1),
      }),
      ({ r, g, b, h, s, l, t }) => {
        const hex =
          "#" +
          r.toString(16).padStart(2, "0") +
          g.toString(16).padStart(2, "0") +
          b.toString(16).padStart(2, "0");
        const pHex = parseValue(hex);
        const pHsl = parseValue(`hsl(${h}, ${s}%, ${l}%)`);
        if (pHex.kind !== "color" || pHsl.kind !== "color") return false;
        if (pHex.r !== r || pHex.g !== g || pHex.b !== b || pHex.a !== 1) return false;
        if (pHsl.r < 0 || pHsl.r > 255 || pHsl.g < 0 || pHsl.g > 255 || pHsl.b < 0 || pHsl.b > 255) {
          return false;
        }
        if (mixValue(pHsl, pHex, 1) !== `rgba(${r}, ${g}, ${b}, 1)`) return false;
        const mid = mixValue(pHsl, pHex, t);
        return typeof mid === "string" && mid.startsWith("rgba(");
      },
      { runs: 150, seed: 0x7a12 },
    );
  });

  it("never throws on arbitrary strings in parseValue", () => {
    forall(
      gen.string("abc0123456789pxrgbhsl()#.,% -+/", 0, 28),
      (raw) => {
        const parsed = parseValue(raw);
        return (
          parsed.kind === "number" ||
          parsed.kind === "unit" ||
          parsed.kind === "color" ||
          parsed.kind === "complex" ||
          parsed.kind === "opaque"
        );
      },
      { runs: 200, seed: 0x7a13 },
    );
  });
});

describe("path morph invariants", () => {
  it("clamps progress and preserves endpoints and linear midpoints", () => {
    const round3 = (n: number): number => {
      const r = Math.round(n * 1000) / 1000;
      return Object.is(r, -0) ? 0 : r;
    };

    forall(
      gen.record({
        ax: gen.int(-200, 200),
        ay: gen.int(-200, 200),
        alx: gen.int(-200, 200),
        aly: gen.int(-200, 200),
        bx: gen.int(-200, 200),
        by: gen.int(-200, 200),
        blx: gen.int(-200, 200),
        bly: gen.int(-200, 200),
      }),
      ({ ax, ay, alx, aly, bx, by, blx, bly }) => {
        const d1 = `M ${ax} ${ay} L ${alx} ${aly} Z`;
        const d2 = `M ${bx} ${by} L ${blx} ${bly} Z`;
        const morph = morphPath(d1, d2);
        if (morph.commands !== 3) return false;
        if (morph.at(0) !== d1) return false;
        if (morph.at(1) !== d2) return false;
        if (morph.at(-0.5) !== d1 || morph.at(Number.NaN) !== d1) return false;
        if (morph.at(1.5) !== d2) return false;
        const expectedMid = `M ${round3((ax + bx) / 2)} ${round3((ay + by) / 2)} L ${round3((alx + blx) / 2)} ${round3((aly + bly) / 2)} Z`;
        return morph.at(0.5) === expectedMid;
      },
      { runs: 150, seed: 0x9a74 },
    );
  });
});

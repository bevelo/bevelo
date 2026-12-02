import { describe, expect, it } from "vite-plus/test";
import { presenceGroupStep, presenceStep } from "../src/pure/presence";
import type { PresenceEvent, PresenceGroupState, PresenceMode, PresenceState } from "../src/pure/presence";

const STATES: readonly PresenceState[] = ["closed", "entering", "open", "exiting"];
const EVENTS: readonly (readonly [string, PresenceEvent])[] = [
  ["show", { type: "show" }],
  ["hide", { type: "hide" }],
  ["settled(entering)", { type: "settled", phase: "entering" }],
  ["settled(exiting)", { type: "settled", phase: "exiting" }],
];

// Every state against every event. Cells not listed return the state unchanged.
const TABLE: Readonly<Record<string, PresenceState>> = {
  "closed show": "entering",
  "entering settled(entering)": "open",
  "entering hide": "exiting",
  "open hide": "exiting",
  "exiting show": "entering",
  "exiting settled(exiting)": "closed",
};

describe("presenceStep", () => {
  for (const state of STATES) {
    for (const [name, event] of EVENTS) {
      const expected = TABLE[`${state} ${name}`] ?? state;
      it(`${state} + ${name} -> ${expected}`, () => {
        expect(presenceStep(state, event)).toBe(expected);
      });
    }
  }

  it("reopening during an exit and then a late exit settle stays entering", () => {
    const reopened = presenceStep("exiting", { type: "show" });
    expect(presenceStep(reopened, { type: "settled", phase: "exiting" })).toBe("entering");
  });
});

function group(mode: PresenceMode, entries: readonly (readonly [string, PresenceState])[]): PresenceGroupState {
  return { mode, entries: entries.map(([key, state]) => ({ key, state })) };
}

function pairs(state: PresenceGroupState): string[] {
  return state.entries.map((entry) => `${entry.key}:${entry.state}`);
}

function sync(state: PresenceGroupState, keys: readonly string[]): PresenceGroupState {
  return presenceGroupStep(state, { type: "sync", keys });
}

function settle(state: PresenceGroupState, key: string, phase: "entering" | "exiting"): PresenceGroupState {
  return presenceGroupStep(state, { type: "settled", key, phase });
}

describe("presenceGroupStep sync", () => {
  it("enters new keys in key order", () => {
    expect(pairs(sync(group("sync", []), ["a", "b"]))).toEqual(["a:entering", "b:entering"]);
  });

  it("keeps an exiting entry after its last surviving neighbour", () => {
    const start = group("sync", [["a", "open"], ["b", "open"], ["c", "open"], ["d", "open"]]);
    expect(pairs(sync(start, ["a", "c", "e"]))).toEqual(["a:open", "b:exiting", "c:open", "d:exiting", "e:entering"]);
  });

  it("keeps a leading exiting entry first", () => {
    const start = group("sync", [["a", "open"], ["b", "open"]]);
    expect(pairs(sync(start, ["c", "b"]))).toEqual(["a:exiting", "c:entering", "b:open"]);
  });

  it("keeps consecutive exits in their order and a later sync keeps them pinned", () => {
    const start = group("sync", [["a", "open"], ["b", "open"], ["c", "open"], ["d", "open"]]);
    const first = sync(start, ["a", "d"]);
    expect(pairs(first)).toEqual(["a:open", "b:exiting", "c:exiting", "d:open"]);
    expect(pairs(sync(first, ["a", "d", "e"]))).toEqual(["a:open", "b:exiting", "c:exiting", "d:open", "e:entering"]);
  });

  it("reverses an exiting key that comes back", () => {
    const start = group("sync", [["a", "exiting"]]);
    expect(pairs(sync(start, ["a"]))).toEqual(["a:entering"]);
  });

  it("returns the same state when the keys did not change anything", () => {
    const start = group("sync", [["a", "open"], ["b", "entering"]]);
    expect(sync(start, ["a", "b"])).toBe(start);
  });

  it("keeps unchanged entry objects", () => {
    const start = group("sync", [["a", "open"], ["b", "open"]]);
    const next = sync(start, ["a"]);
    expect(next.entries[0]).toBe(start.entries[0]);
  });

  it("ignores a duplicate key", () => {
    expect(pairs(sync(group("sync", []), ["a", "a"]))).toEqual(["a:entering"]);
  });
});

describe("presenceGroupStep settled", () => {
  it("opens an entry whose enter settled", () => {
    expect(pairs(settle(group("sync", [["a", "entering"]]), "a", "entering"))).toEqual(["a:open"]);
  });

  it("drops an entry whose exit settled", () => {
    expect(pairs(settle(group("sync", [["a", "open"], ["b", "exiting"]]), "b", "exiting"))).toEqual(["a:open"]);
  });

  it("ignores a stale settle for a phase the entry left", () => {
    const start = group("sync", [["a", "entering"]]);
    expect(settle(start, "a", "exiting")).toBe(start);
  });

  it("ignores a settle for an unknown key", () => {
    const start = group("sync", [["a", "open"]]);
    expect(settle(start, "z", "exiting")).toBe(start);
  });
});

describe("presenceGroupStep wait", () => {
  it("holds new keys closed until nothing exits, then enters them", () => {
    const start = group("wait", [["a", "open"]]);
    const swapped = sync(start, ["b"]);
    expect(pairs(swapped)).toEqual(["a:exiting", "b:closed"]);
    expect(pairs(settle(swapped, "a", "exiting"))).toEqual(["b:entering"]);
  });

  it("enters new keys at once when nothing exits", () => {
    expect(pairs(sync(group("wait", [["a", "open"]]), ["a", "b"]))).toEqual(["a:open", "b:entering"]);
  });

  it("drops a held key that is removed before it ever entered", () => {
    const held = sync(group("wait", [["a", "open"]]), ["b"]);
    expect(pairs(sync(held, []))).toEqual(["a:exiting"]);
  });

  it("lets a returning exiting key reverse while others still exit", () => {
    const start = group("wait", [["a", "open"], ["b", "open"]]);
    const leaving = sync(start, []);
    expect(pairs(sync(leaving, ["a"]))).toEqual(["a:entering", "b:exiting"]);
  });
});

describe("presenceGroupStep popLayout", () => {
  it("orders like sync", () => {
    const entries: readonly (readonly [string, PresenceState])[] = [["a", "open"], ["b", "open"], ["c", "open"]];
    expect(pairs(sync(group("popLayout", entries), ["a", "c", "d"]))).toEqual(pairs(sync(group("sync", entries), ["a", "c", "d"])));
  });
});

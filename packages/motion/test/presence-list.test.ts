/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { createStage } from "../src/live/stage";
import type { PresenceList, PresenceMode } from "../src/live/presence";
import { createPresenceList } from "../src/live/presence";
import type { Stage, Track } from "../src/live/types";

// jsdom is here for one reason: a stage needs an element. Presence itself reads no DOM
// — it asks the stage whether it has settled — and every frame in these tests is one the
// test asked for, through the runtime's manual loop.

interface Child {
  readonly stage: Stage;
  readonly track: Track;
  /** Moves the child's opacity: its enter and exit motion. */
  to(opacity: number): void;
}

/**
 * One child: an element, a stage on the manual loop, and the intent the test moves.
 * The stage's policy is a linear tween, so "has it settled yet?" is arithmetic instead
 * of a spring's asymptote.
 */
function createChild(loop: ManualFrameLoop, durationMs = 100): Child {
  const element = document.createElement("div");
  document.body.append(element);
  const stage = createStage(element, {
    frame: loop,
    reducedMotion: () => false,
    policy: { type: "tween", durationMs, ease: "linear" },
  });
  let opacity = 1;
  const track = stage.track({ name: "opacity", intent: () => opacity, role: "opacity" });
  return {
    stage,
    track,
    to(next: number): void {
      opacity = next;
      // The host's own signal that an intent changed; presence only adds the frame it
      // needs in order to observe the settle.
      stage.request();
    },
  };
}

/** The child the test created, failing by name instead of by a non-null assertion. */
function childOf(children: ReadonlyMap<string, Child>, key: string): Child {
  const child = children.get(key);
  if (child === undefined) throw new Error("the test asked for a child it never created: " + key);
  return child;
}

function keysOf(presence: PresenceList<string>): string[] {
  return presence.entries.map((entry) => entry.key);
}

function phasesOf(presence: PresenceList<string>): string[] {
  return presence.entries.map((entry) => entry.phase);
}

/** A list whose children are all settled and attached: the state most tests start from. */
function mounted(
  keys: readonly string[],
  loop: ManualFrameLoop,
  mode?: PresenceMode,
): { readonly presence: PresenceList<string>; readonly children: ReadonlyMap<string, Child> } {
  // exactOptionalPropertyTypes: an absent mode means "default", a present one holding
  // undefined does not, so the key is only added when there is something to pass.
  const presence = createPresenceList<string>({
    frame: loop,
    ...(mode === undefined ? {} : { mode }),
  });
  const children = new Map<string, Child>();
  for (const key of keys) children.set(key, createChild(loop));
  presence.sync([...keys]);
  for (const [key, child] of children) presence.attach(key, child.stage);
  loop.advance(16);
  return { presence, children };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("createPresenceList membership", () => {
  it("keeps a disappeared key in entries as exiting until its stage settles, then fires onSettled once", () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a", "b", "c"], loop);
    expect(phasesOf(presence)).toEqual(["present", "present", "present"]);

    const settled = vi.fn();
    presence.onSettled(settled);

    childOf(children, "b").to(0);
    presence.sync(["a", "c"]);
    loop.advance(16);

    // The exit tween has only started, so the entry is still listed — and so is its
    // element. The default mode trails a leaving entry after the live keys, which is what
    // lets a host position it over the gap instead of holding the slot.
    expect(keysOf(presence)).toEqual(["a", "c", "b"]);
    expect(phasesOf(presence)).toEqual(["present", "present", "exiting"]);
    expect(childOf(children, "b").track.settled).toBe(false);
    expect(settled).not.toHaveBeenCalled();

    loop.advance(200);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith("b");
    expect(keysOf(presence)).toEqual(["a", "c"]);

    // Once is once: more frames do not report the key again.
    for (let index = 0; index < 4; index += 1) {
      loop.request();
      loop.advance(16);
    }
    expect(settled).toHaveBeenCalledTimes(1);
    presence.dispose();
  });

  it("settles an exit whose target never changes again, on the frame the stage's track does", () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a", "b"], loop);
    const settled = vi.fn();
    presence.onSettled(settled);

    // One sync, one intent change, and then nothing but frames: no timeout, no repeated
    // sync, no re-target. The stage's own settle is the only signal presence has.
    childOf(children, "b").to(0);
    presence.sync(["a"]);
    // The first frame is the one that starts the exit; from there the loop only advances.
    loop.advance(16);
    expect(childOf(children, "b").track.settled).toBe(false);
    let steps = 1;
    while (!childOf(children, "b").track.settled && steps < 100) {
      expect(keysOf(presence)).toContain("b");
      loop.advance(16);
      steps += 1;
    }

    expect(childOf(children, "b").track.settled).toBe(true);
    expect(steps).toBeGreaterThan(1);
    expect(steps).toBeLessThan(100);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(keysOf(presence)).toEqual(["a"]);
    presence.dispose();
  });

  it("revives a key that comes back mid-exit: present again, and never removed", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const children = new Map<string, Child>([
      ["a", createChild(loop, 400)],
      ["b", createChild(loop, 400)],
    ]);
    presence.sync(["a", "b"]);
    for (const [key, child] of children) presence.attach(key, child.stage);
    loop.advance(16);
    expect(phasesOf(presence)).toEqual(["present", "present"]);

    const settled = vi.fn();
    presence.onSettled(settled);

    const b = childOf(children, "b");
    b.to(0);
    presence.sync(["a"]);
    loop.advance(64);
    expect(phasesOf(presence)).toEqual(["present", "exiting"]);
    const mid = b.track.value();
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(b.track.settled).toBe(false);

    b.to(1);
    presence.sync(["a", "b"]);
    expect(phasesOf(presence)).toEqual(["present", "present"]);

    // The same stage, re-segmented from where it is: the next frame reports the mid
    // value, not 0 and not 1, which is what "revived, not remounted" has to mean.
    loop.advance(16);
    expect(b.track.value()).toBeCloseTo(mid, 6);
    loop.advance(600);
    expect(b.track.value()).toBe(1);
    expect(settled).not.toHaveBeenCalled();
    expect(keysOf(presence)).toEqual(["a", "b"]);
    presence.dispose();
  });

  it("rejects a duplicate key instead of rendering one child twice", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });

    expect(() => presence.sync(["a", "a"])).toThrow(/twice/);
    // The check runs before any mutation, so a rejected sync leaves the list alone.
    expect(presence.entries).toEqual([]);
    presence.dispose();
  });

  it("returns one entries array while nothing changed, so a memoised child sees one dependency", () => {
    const loop = createManualFrameLoop();
    const { presence } = mounted(["a"], loop);
    const first = presence.entries;
    expect(presence.entries).toBe(first);

    // A sync with the same keys and the same phases is not a change.
    presence.sync(["a"]);
    expect(presence.entries).toBe(first);

    presence.sync(["a", "b"]);
    expect(presence.entries).not.toBe(first);
    presence.dispose();
  });
});

describe("createPresenceList lifecycle updates", () => {
  it("clears a forced settle when the key revives", () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a"], loop);
    const child = childOf(children, "a");
    child.to(0);
    presence.sync([]);
    presence.forceSettle("a");
    presence.sync(["a"]);
    expect(phasesOf(presence)).toEqual(["present"]);

    child.to(0);
    presence.sync([]);
    loop.advance(16);
    expect(phasesOf(presence)).toEqual(["exiting"]);
    loop.advance(200);
    expect(keysOf(presence)).toEqual([]);
  });

  it("changes the mode of an existing list", () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a", "b"], loop);
    childOf(children, "b").to(0);
    presence.sync(["a"]);
    expect(phasesOf(presence)).toEqual(["present", "exiting"]);

    presence.setMode("wait");
    presence.sync(["a", "c"]);
    expect(keysOf(presence)).toEqual(["a", "b"]);
    loop.advance(200);
    expect(keysOf(presence)).toEqual(["a", "c"]);
  });
});

describe("createPresenceList modes", () => {
  it('mode: "wait" starts no entering child until the exiting ones have settled', () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop, mode: "wait" });
    const children = new Map<string, Child>([
      ["a", createChild(loop, 200)],
      ["b", createChild(loop, 200)],
      ["c", createChild(loop, 200)],
    ]);
    presence.sync(["a", "b"]);
    for (const key of ["a", "b"]) presence.attach(key, childOf(children, key).stage);
    loop.advance(16);
    expect(keysOf(presence)).toEqual(["a", "b"]);

    const seenInCallback: string[][] = [];
    presence.onSettled(() => {
      seenInCallback.push(keysOf(presence));
    });

    childOf(children, "b").to(0);
    presence.sync(["a", "c"]);
    loop.advance(16);
    loop.advance(64);

    // c is wanted, b is still leaving: c is held back, so a host reading entries has no
    // element to start yet.
    expect(keysOf(presence)).toEqual(["a", "b"]);
    expect(keysOf(presence)).not.toContain("c");

    loop.advance(300);
    // c starts in the frame the last exit settled, and the host hears about it in the
    // same callback that tells it to unmount b.
    expect(seenInCallback).toEqual([["a", "c"]]);
    expect(keysOf(presence)).toEqual(["a", "c"]);
    // No stage was attached for c yet, so there is nothing to wait for: it is present.
    expect(phasesOf(presence)).toEqual(["present", "present"]);

    presence.attach("c", childOf(children, "c").stage);
    loop.advance(16);
    expect(phasesOf(presence)).toEqual(["present", "present"]);
    presence.dispose();
  });

  it('mode: "keep" keeps a leaving entry in the slot it had, in the order it had', () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a", "b", "c"], loop, "keep");
    const settled = vi.fn();
    presence.onSettled(settled);

    childOf(children, "b").to(0);
    presence.sync(["a", "c"]);
    loop.advance(16);

    // The slot is held: a host rendering entries in flow does not jump.
    expect(keysOf(presence)).toEqual(["a", "b", "c"]);
    expect(phasesOf(presence)).toEqual(["present", "exiting", "present"]);

    loop.advance(200);
    expect(keysOf(presence)).toEqual(["a", "c"]);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith("b");
    presence.dispose();
  });

  it('mode: "keep" holds two leaving entries in their own slots while they settle at different times', () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop, mode: "keep" });
    const children = new Map<string, Child>([
      ["a", createChild(loop, 100)],
      ["b", createChild(loop, 100)],
      ["c", createChild(loop, 300)],
      ["d", createChild(loop, 100)],
    ]);
    presence.sync(["a", "b", "c", "d"]);
    for (const [key, child] of children) presence.attach(key, child.stage);
    loop.advance(16);

    const settled: string[] = [];
    presence.onSettled((key) => {
      settled.push(key);
    });

    // b and c leave with different durations, so they settle in the opposite order from
    // the one they are listed in.
    childOf(children, "b").to(0);
    childOf(children, "c").to(0);
    presence.sync(["a", "d"]);
    loop.advance(16);
    expect(keysOf(presence)).toEqual(["a", "b", "c", "d"]);

    loop.advance(200);
    expect(settled).toEqual(["b"]);
    // The survivor keeps its slot even though the entry before it went first.
    expect(keysOf(presence)).toEqual(["a", "c", "d"]);

    loop.advance(300);
    expect(settled).toEqual(["b", "c"]);
    expect(keysOf(presence)).toEqual(["a", "d"]);
    presence.dispose();
  });

  it('mode: "keep" appends a leaving entry whose whole tail is leaving too', () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop, mode: "keep" });
    const children = new Map<string, Child>();
    for (const key of ["a", "b", "c", "d"]) children.set(key, createChild(loop, 400));
    presence.sync(["a", "b", "c", "d"]);
    for (const [key, child] of children) presence.attach(key, child.stage);
    loop.advance(16);

    // Every key after b leaves as well, so b has no surviving successor to anchor on: it
    // is appended, and the three keep the relative order they had.
    for (const key of ["b", "c", "d"]) childOf(children, key).to(0);
    presence.sync(["a"]);
    loop.advance(16);
    expect(keysOf(presence)).toEqual(["a", "b", "c", "d"]);

    loop.advance(600);
    expect(keysOf(presence)).toEqual(["a"]);
    presence.dispose();
  });

  it("rejects an unknown mode instead of silently using the default", () => {
    const loop = createManualFrameLoop();
    // A mode that comes from a host's config is not checked by the compiler.
    const mode = "popLayout" as PresenceMode;
    expect(() => createPresenceList<string>({ frame: loop, mode })).toThrow(/unknown mode/);
  });

  it('mode: "wait" drains the held keys in a sync when the exit is revoked', () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop, mode: "wait" });
    const children = new Map<string, Child>([
      ["a", createChild(loop, 400)],
      ["b", createChild(loop, 400)],
      ["c", createChild(loop, 400)],
    ]);
    presence.sync(["a", "b"]);
    for (const key of ["a", "b"]) presence.attach(key, childOf(children, key).stage);
    loop.advance(16);

    const b = childOf(children, "b");
    b.to(0);
    presence.sync(["a", "c"]);
    loop.advance(16);
    // b is leaving and c is held: exactly the state the exit created.
    expect(keysOf(presence)).toEqual(["a", "b"]);

    // b comes back, so nothing is leaving any more and c may start now, in this sync,
    // rather than waiting for a settle that will never come.
    b.to(1);
    presence.sync(["a", "b", "c"]);
    expect(keysOf(presence)).toEqual(["a", "b", "c"]);
    expect(presence.entries[2]?.phase).toBe("entering");
    presence.dispose();
  });

  it("removes a zero-duration exit on the next frame, not after a timeout", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    // A zero-duration policy: an exit lands in the one frame that notices the intent, so a
    // timeout would be the only thing keeping the entry listed.
    const children = new Map<string, Child>([
      ["a", createChild(loop, 0)],
      ["b", createChild(loop, 0)],
    ]);
    presence.sync(["a", "b"]);
    for (const [key, child] of children) presence.attach(key, child.stage);
    loop.advance(16);
    expect(phasesOf(presence)).toEqual(["present", "present"]);

    const settled = vi.fn();
    presence.onSettled(settled);

    childOf(children, "b").to(0);
    presence.sync(["a"]);
    // A sync is a membership decision, not a frame: nothing is removed by sync itself.
    expect(keysOf(presence)).toEqual(["a", "b"]);

    loop.advance(16);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith("b");
    expect(keysOf(presence)).toEqual(["a"]);
    presence.dispose();
  });
});

describe("createPresenceList phases", () => {
  it("reports entering until the child's own stage settles", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const child = createChild(loop, 400);

    // The child is already moving when its key arrives: the phase is a question about the
    // stage, not about how many frames the key has been listed.
    child.to(0);
    loop.advance(16);
    expect(child.track.settled).toBe(false);
    presence.sync(["a"]);
    presence.attach("a", child.stage);
    expect(phasesOf(presence)).toEqual(["entering"]);

    loop.advance(64);
    expect(phasesOf(presence)).toEqual(["entering"]);

    loop.advance(600);
    expect(phasesOf(presence)).toEqual(["present"]);

    // A key with no stage has nothing to animate, so it is presented on its first
    // observation rather than waiting for a stage that may never be attached.
    presence.sync(["a", "b"]);
    expect(presence.entries[1]?.phase).toBe("entering");
    loop.advance(16);
    expect(presence.entries[1]?.phase).toBe("present");
    presence.dispose();
  });
});

describe("createPresenceList teardown", () => {
  it("dispose() mid-exit forgets the keys and fires nothing", () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a", "b"], loop);
    const settled = vi.fn();
    presence.onSettled(settled);

    childOf(children, "b").to(0);
    presence.sync(["a"]);
    loop.advance(16);
    expect(phasesOf(presence)).toEqual(["present", "exiting"]);

    presence.dispose();
    expect(presence.entries).toEqual([]);

    loop.advance(500);
    expect(settled).not.toHaveBeenCalled();
    expect(() => presence.sync(["a"])).toThrow(/after dispose/);
  });

  it("ignores attach() for a key that is not listed, because a ref cleanup can lose the race", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const child = createChild(loop);

    expect(() => presence.attach("ghost", child.stage)).not.toThrow();
    expect(presence.entries).toEqual([]);
    presence.dispose();
  });

  it("stops reporting a key once its listener unsubscribes", () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a", "b"], loop);
    const settled = vi.fn();
    const unsubscribe = presence.onSettled(settled);
    unsubscribe();

    childOf(children, "b").to(0);
    presence.sync(["a"]);
    loop.advance(200);

    // The exit still happened and the key is still removed; only the report is gone.
    expect(settled).not.toHaveBeenCalled();
    expect(keysOf(presence)).toEqual(["a"]);
    presence.dispose();
  });

  it("makes onSettled after dispose inert, so a teardown path cannot throw", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    presence.dispose();

    const listener = vi.fn();
    const unsubscribe = presence.onSettled(listener);
    expect(() => unsubscribe()).not.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("createPresenceList notifications", () => {
  it("hands the new entries array to subscribers on membership, phase and order changes", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const seen: string[][] = [];
    const arrays: (readonly { readonly key: string; readonly phase: string }[])[] = [];
    presence.subscribe((entries) => {
      arrays.push(entries);
      seen.push(entries.map((entry) => entry.key + ":" + entry.phase));
    });

    presence.sync(["a"]);
    expect(seen).toEqual([["a:entering"]]);
    // The array a listener is handed is the array the getter hands out, so a host can store
    // it and compare by identity — the useSyncExternalStore contract, with no adapter state.
    expect(arrays[0]).toBe(presence.entries);

    loop.advance(16);
    expect(seen).toEqual([["a:entering"], ["a:present"]]);

    presence.sync(["a", "b"]);
    expect(seen[2]).toEqual(["a:present", "b:entering"]);

    // A reorder is a change a host rendering entries in order has to hear.
    presence.sync(["b", "a"]);
    expect(seen[3]).toEqual(["b:entering", "a:present"]);

    loop.advance(16);
    expect(seen[4]).toEqual(["b:present", "a:present"]);

    // An exit is reported as a phase, and the removal as the array without the key.
    presence.sync(["b"]);
    expect(seen[5]).toEqual(["b:present", "a:exiting"]);
    loop.advance(16);
    expect(seen[6]).toEqual(["b:present"]);
    presence.dispose();
  });

  it("does not notify when a sync changes nothing", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    presence.sync(["a"]);
    const listener = vi.fn();
    presence.subscribe(listener);

    presence.sync(["a"]);
    expect(listener).not.toHaveBeenCalled();
    presence.dispose();
  });

  it("does not re-enter a listener that changes the list: it hears the follow-up snapshot after this dispatch", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const seen: string[][] = [];
    let inside = false;
    presence.subscribe((entries) => {
      expect(inside).toBe(false);
      inside = true;
      seen.push(entries.map((entry) => entry.key));
      // A listener that re-renders calls sync() — the machine's own instruction — so a dispatch
      // that re-entered it would run against a list mid-rebuild.
      if (seen.length === 1) presence.sync(["a", "b"]);
      inside = false;
    });

    presence.sync(["a"]);
    expect(seen).toEqual([["a"], ["a", "b"]]);
    presence.dispose();
  });

  it("makes subscribe after dispose inert, so a teardown path cannot throw", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    presence.dispose();
    const listener = vi.fn();
    const unsubscribe = presence.subscribe(listener);
    expect(() => unsubscribe()).not.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });

  it("stops notifying once a listener unsubscribes, without making the next listener skip the change", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const second = vi.fn();
    const unsubscribe = presence.subscribe(() => {
      unsubscribe();
    });
    presence.subscribe(second);

    presence.sync(["a"]);
    // The first listener removed itself during the dispatch; the one after it still heard the
    // change (a Set iterated live would have skipped it).
    expect(second).toHaveBeenCalledTimes(1);
    presence.sync(["a", "b"]);
    expect(second).toHaveBeenCalledTimes(2);
    presence.dispose();
  });
});

describe("createPresenceList detach", () => {
  it("removes the key now, with no exit phase and no settle callback", () => {
    const loop = createManualFrameLoop();
    const { presence } = mounted(["a", "b"], loop);
    const settled = vi.fn();
    const notified = vi.fn();
    presence.onSettled(settled);
    presence.subscribe(notified);
    notified.mockClear();

    presence.detach("b");
    expect(keysOf(presence)).toEqual(["a"]);
    expect(phasesOf(presence)).toEqual(["present"]);
    // One notification, with the array the host should render now: no "exiting" phase at all,
    // because there is no exit to play.
    expect(notified).toHaveBeenCalledTimes(1);
    expect(notified.mock.calls[0]?.[0]).toBe(presence.entries);

    loop.advance(200);
    expect(settled).not.toHaveBeenCalled();
    presence.dispose();
  });

  it("detaches during an exit rather than waiting for it", () => {
    const loop = createManualFrameLoop();
    const { presence, children } = mounted(["a", "b"], loop);
    const settled = vi.fn();
    presence.onSettled(settled);

    childOf(children, "b").to(0);
    presence.sync(["a"]);
    loop.advance(16);
    expect(phasesOf(presence)).toEqual(["present", "exiting"]);

    presence.detach("b");
    expect(keysOf(presence)).toEqual(["a"]);
    loop.advance(500);
    expect(settled).not.toHaveBeenCalled();
    presence.dispose();
  });

  it("ignores an unknown key, because a teardown path calls it twice", () => {
    const loop = createManualFrameLoop();
    const { presence } = mounted(["a"], loop);
    const notified = vi.fn();
    presence.subscribe(notified);

    expect(() => presence.detach("ghost")).not.toThrow();
    expect(keysOf(presence)).toEqual(["a"]);
    expect(notified).not.toHaveBeenCalled();
    presence.dispose();
    // Inert after dispose too, like attach().
    expect(() => presence.detach("a")).not.toThrow();
  });

  it("disposes a stage it owns and leaves a borrowed one to the host", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const owned = createChild(loop);
    const borrowed = createChild(loop);
    presence.sync(["owned", "borrowed"]);
    presence.attach("owned", owned.stage, { owned: true });
    presence.attach("borrowed", borrowed.stage);
    loop.advance(16);

    const ownedDispose = vi.spyOn(owned.stage, "dispose");
    const borrowedDispose = vi.spyOn(borrowed.stage, "dispose");

    presence.detach("owned");
    expect(ownedDispose).toHaveBeenCalledTimes(1);
    presence.detach("borrowed");
    // The host built it and the host tears it down: a list that disposed a stage a component is
    // still writing to would make the host's next frame a no-op.
    expect(borrowedDispose).not.toHaveBeenCalled();
    presence.dispose();
  });

  it("keeps the ownership flag across a re-attach, and disposes the stage a swap replaced", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const first = createChild(loop);
    const second = createChild(loop);
    presence.sync(["a"]);
    presence.attach("a", first.stage, { owned: true });
    loop.advance(16);

    const firstDispose = vi.spyOn(first.stage, "dispose");
    const secondDispose = vi.spyOn(second.stage, "dispose");
    // A tag swap: a different stage for the same key. The old one was ours, so it goes now
    // rather than leaking the frames it still owns.
    presence.attach("a", second.stage);
    expect(firstDispose).toHaveBeenCalledTimes(1);

    // The flag survives an attach that does not mention it: a React child re-attaches on every
    // commit without options, and resetting ownership there would leave the stage to nobody.
    presence.detach("a");
    expect(secondDispose).toHaveBeenCalledTimes(1);
    presence.dispose();
  });

  it("disposes an owned stage when an exit settles, and when the list itself is disposed", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop });
    const leaving = createChild(loop, 100);
    const staying = createChild(loop);
    presence.sync(["leaving", "staying"]);
    presence.attach("leaving", leaving.stage, { owned: true });
    presence.attach("staying", staying.stage, { owned: true });
    loop.advance(16);

    const leavingDispose = vi.spyOn(leaving.stage, "dispose");
    const stayingDispose = vi.spyOn(staying.stage, "dispose");
    leaving.to(0);
    presence.sync(["staying"]);
    loop.advance(16);
    expect(phasesOf(presence)).toEqual(["present", "exiting"]);
    expect(leavingDispose).not.toHaveBeenCalled();

    loop.advance(600);
    expect(keysOf(presence)).toEqual(["staying"]);
    expect(leavingDispose).toHaveBeenCalledTimes(1);

    presence.dispose();
    expect(stayingDispose).toHaveBeenCalledTimes(1);
  });

  it("releases the keys wait mode was holding when the last leaver is detached", () => {
    const loop = createManualFrameLoop();
    const presence = createPresenceList<string>({ frame: loop, mode: "wait" });
    const a = createChild(loop, 400);
    const b = createChild(loop, 400);
    presence.sync(["a", "b"]);
    presence.attach("a", a.stage);
    presence.attach("b", b.stage);
    loop.advance(16);

    b.to(0);
    presence.sync(["a", "c"]);
    // "c" arrived while "b" is leaving: wait mode holds it out of entries.
    expect(keysOf(presence)).toEqual(["a", "b"]);
    expect(phasesOf(presence)).toEqual(["present", "exiting"]);

    presence.detach("b");
    // The exit is gone without a settle, so the held key starts in the same call.
    expect(keysOf(presence)).toEqual(["a", "c"]);
    expect(presence.entries[1]?.phase).toBe("entering");
    presence.dispose();
  });
});

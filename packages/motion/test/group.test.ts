/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { createGroup } from "../src/live/group";
import type { Group, GroupDirection } from "../src/live/group";
import { createStage } from "../src/live/stage";
import type { Stage, Track } from "../src/live/types";
import type { Policy } from "../src/pure/types";

// A group is a schedule, so these tests are about *when* values move, not about the
// curve they move on: one real div and one stage per child, a linear tween, and the
// manual frame loop as the only source of time. The only stub is jsdom's missing layout,
// which the engine does not consult here.

const FRAME_MS = 16;
/** Where every child rests before a play moves it: the fallback its intent reads while held. */
const CLOSED = 240;
/** Where a play sends it. */
const OPEN = 0;
/** The group's own stage rest value, a smaller travel so its frames are cheap to count. */
const PANEL_REST = 80;
/** Linear on purpose: every intermediate value is arithmetic a reader can check by hand. */
const LINEAR: Policy = { type: "tween", durationMs: 200, ease: "linear" };

function createElement(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

interface Child {
  readonly key: string;
  readonly element: HTMLElement;
  readonly stage: Stage;
  readonly track: Track;
}

/**
 * One real div, one stage and one y track per key, gated by the group. The intent reads
 * the group's target or the child's rest value, which is what makes a held child still:
 * the intent is unchanged, so the track has no reason to re-segment.
 */
function mount(loop: ManualFrameLoop, group: Group, keys: readonly string[]): Child[] {
  return keys.map((key) => {
    const element = createElement();
    const stage = createStage(element, { frame: loop, reducedMotion: () => false, policy: LINEAR });
    // add() comes first: createTrack reads the intent once, when the track is registered.
    group.add(key, stage);
    const track = stage.track({
      name: "y",
      intent: () => group.targetOf(key, "y") ?? CLOSED,
      role: "transform",
    });
    return { key, element, stage, track };
  });
}

/**
 * Drains the frames the stages asked for at creation. Two is enough and exact: the first
 * writes every initial value and asks for a successor, the second finds nothing to write.
 */
function settleMount(loop: ManualFrameLoop): void {
  loop.advance(2 * FRAME_MS);
}

/** The frame index on which each probe first leaves `from`; 0 when it never does. */
function firstMoves(
  loop: ManualFrameLoop,
  probes: readonly (() => number)[],
  from: number,
  frames: number,
): number[] {
  const first: number[] = probes.map(() => 0);
  for (let frame = 1; frame <= frames; frame += 1) {
    loop.advance(FRAME_MS);
    probes.forEach((read, index) => {
      const current = first[index];
      if (current === 0 && read() !== from) first[index] = frame;
    });
  }
  return first;
}

function values(children: readonly Child[]): number[] {
  return children.map((child) => child.track.value());
}

/** A probe's value; a missing index is a broken fixture, not a behaviour under test. */
function valueAt(children: readonly Child[], index: number): number {
  const child = children[index];
  if (child === undefined) throw new Error("no child at " + index);
  return child.track.value();
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("createGroup", () => {
  it("releases its children in order, one stagger apart", () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b", "c"]);
    settleMount(loop);

    void group.play({ y: OPEN }, { stagger: 40 });

    // 40 ms is 2.5 frames, so a child starts on the first frame at or past its offset:
    // a at +16 ms, b at +48, c at +80. Each tween reports its start value on its release
    // frame and its first movement one frame later, hence the two-frame gaps.
    expect(firstMoves(loop, children.map((child) => () => child.track.value()), CLOSED, 24)).toEqual([
      2, 4, 6,
    ]);
    expect(values(children)).toEqual([OPEN, OPEN, OPEN]);
  });

  it("waits for the delay before the first child starts", () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b", "c"]);
    settleMount(loop);

    void group.play({ y: OPEN }, { delay: 64 });

    // 64 ms of delay is four frames of waiting, and the fifth frame is the one that moves:
    // the release frame only starts the segment, it does not sample it yet.
    for (let frame = 0; frame < 4; frame += 1) loop.advance(FRAME_MS);
    expect(values(children)).toEqual([CLOSED, CLOSED, CLOSED]);

    loop.advance(FRAME_MS);
    expect(valueAt(children, 0)).toBeLessThan(CLOSED);
  });

  it("starts from the last child when the direction is reverse", () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b", "c"]);
    settleMount(loop);

    void group.play({ y: OPEN }, { stagger: 40, direction: "reverse" });

    expect(firstMoves(loop, children.map((child) => () => child.track.value()), CLOSED, 24)).toEqual([
      6, 4, 2,
    ]);
  });

  it("ripples out from the middle when the direction is center", () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b", "c", "d"]);
    settleMount(loop);

    void group.play({ y: OPEN }, { stagger: 40, direction: "center" });

    // The middle two sit half a slot from the centre (20 ms each), the outer two one and a
    // half slots (60 ms), so the inner pair moves two frames before the outer pair.
    expect(firstMoves(loop, children.map((child) => () => child.track.value()), CLOSED, 24)).toEqual([
      5, 3, 3, 5,
    ]);
  });

  it("holds every child until its own stage has settled with when: \"beforeChildren\"", () => {
    const loop = createManualFrameLoop();
    const panelStage = createStage(createElement(), {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 160, ease: "linear" },
    });
    const group = createGroup({ frame: loop, stage: panelStage });
    const panel = panelStage.track({
      name: "y",
      intent: () => group.selfTarget("y") ?? PANEL_REST,
      role: "transform",
    });
    const children = mount(loop, group, ["a", "b", "c"]);
    settleMount(loop);

    void group.play({ y: OPEN }, { stagger: 40, when: "beforeChildren" });
    expect(group.settled).toBe(false);

    let settleFrame = 0;
    const firsts: number[] = children.map(() => 0);
    for (let frame = 1; frame <= 24; frame += 1) {
      loop.advance(FRAME_MS);
      if (settleFrame === 0 && panelStage.settled) settleFrame = frame;
      children.forEach((child, index) => {
        const current = firsts[index];
        if (current === 0 && child.track.value() !== CLOSED) firsts[index] = frame;
      });
    }

    // The panel starts on frame 1 and lands on frame 11; the children cannot start until
    // it has, so the first child moves two frames later — the frame after the one that
    // observed the landing — and the stagger keeps its two-frame spacing after that.
    expect(panel.value()).toBe(OPEN);
    expect(settleFrame).toBe(11);
    expect(firsts).toEqual([13, 15, 17]);

    loop.advance(600);
    expect(values(children)).toEqual([OPEN, OPEN, OPEN]);
    expect(group.settled).toBe(true);
  });

  it("starts its own stage only after the children land with when: \"afterChildren\"", () => {
    const loop = createManualFrameLoop();
    const panelStage = createStage(createElement(), {
      frame: loop,
      reducedMotion: () => false,
      policy: { type: "tween", durationMs: 160, ease: "linear" },
    });
    const group = createGroup({ frame: loop, stage: panelStage });
    const panel = panelStage.track({
      name: "y",
      intent: () => group.selfTarget("y") ?? PANEL_REST,
      role: "transform",
    });
    const children = mount(loop, group, ["a", "b"]);
    settleMount(loop);

    void group.play({ y: OPEN }, { stagger: 40, when: "afterChildren" });

    let frames = 0;
    while (children.some((child) => child.track.value() !== OPEN) && frames < 100) {
      loop.advance(FRAME_MS);
      frames += 1;
    }

    // The children have landed and the panel has not moved yet: it is released on the
    // frame after the one that observed them landing, never before.
    expect(children.map((child) => child.track.value())).toEqual([OPEN, OPEN]);
    expect(panel.value()).toBe(PANEL_REST);

    loop.advance(600);
    expect(panel.value()).toBe(OPEN);
    expect(group.settled).toBe(true);
  });

  it("retargets a play in flight: a released child reverses from where it is, a held one follows the new target", async () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b", "c"]);
    settleMount(loop);

    const first = group.play({ y: OPEN }, { stagger: 40 });

    // a is travelling down, b has just started, c is still held.
    loop.advance(3 * FRAME_MS);
    const aEarly = valueAt(children, 0);
    loop.advance(FRAME_MS);
    const aAtRetarget = valueAt(children, 0);
    const bAtRetarget = valueAt(children, 1);
    expect(aAtRetarget).toBeLessThan(aEarly);

    // The second play brings its own schedule: c is still held, so it takes the *new*
    // slot (two staggers out) and the new target when that slot comes up.
    const retarget = group.play({ y: 400 }, { stagger: 40 });
    expect(group.interrupted).toBe(true);
    expect(group.settled).toBe(false);

    // The first frame after the retarget reports the value the track already had: the new
    // segment starts from (value, velocity), so there is no jump to either stop.
    loop.advance(FRAME_MS);
    expect(valueAt(children, 0)).toBeCloseTo(aAtRetarget, 10);
    expect(valueAt(children, 1)).toBeCloseTo(bAtRetarget, 10);
    expect(valueAt(children, 2)).toBe(CLOSED);

    // Two frames later it is travelling the other way, from where it was interrupted.
    loop.advance(2 * FRAME_MS);
    expect(valueAt(children, 0)).toBeGreaterThan(aAtRetarget);
    // c never opened, so it is on the new schedule: released later, then the new target.
    expect(valueAt(children, 2)).toBe(CLOSED);

    loop.advance(1000);
    expect(values(children)).toEqual([400, 400, 400]);
    expect(group.settled).toBe(true);
    expect(group.interrupted).toBe(false);
    // Both promises settle on the run that replaced the first one; neither rejects.
    await expect(first).resolves.toBeUndefined();
    await expect(retarget).resolves.toBeUndefined();
  });

  it("resolves play() once every child has landed, and settles afterwards", async () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b", "c"]);
    settleMount(loop);
    expect(group.settled).toBe(true);

    const done = group.play({ y: OPEN }, { stagger: 40 });
    expect(group.settled).toBe(false);
    loop.advance(1000);

    await expect(done).resolves.toBeUndefined();
    expect(group.settled).toBe(true);
    expect(values(children)).toEqual([OPEN, OPEN, OPEN]);
  });

  it("resolves immediately when it has nothing to schedule", async () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });

    await expect(group.play({ y: OPEN })).resolves.toBeUndefined();
    expect(group.settled).toBe(true);
    expect(loop.stats.frames).toBe(0);
  });

  it("drops a removed child from the schedule and keeps answering its gate", async () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b"]);
    const extraStage = createStage(createElement(), {
      frame: loop,
      reducedMotion: () => false,
      policy: LINEAR,
    });
    const removeC = group.add("c", extraStage);
    const extra = extraStage.track({
      name: "y",
      intent: () => group.targetOf("c", "y") ?? CLOSED,
      role: "transform",
    });
    settleMount(loop);

    const done = group.play({ y: OPEN }, { stagger: 40 });
    loop.advance(2 * FRAME_MS);
    const heldAt = extra.value();
    removeC();

    loop.advance(1000);
    // c never received a target, and its track kept sampling the gate without throwing:
    // the remove took the slot out of the schedule, not the child's stage.
    expect(extra.value()).toBe(heldAt);
    expect(values(children)).toEqual([OPEN, OPEN]);
    expect(group.settled).toBe(true);
    await expect(done).resolves.toBeUndefined();

    // A key added again is a new child, not the removed one.
    expect(() => group.add("c", extraStage)).not.toThrow();
  });

  it("dispose() stops the schedule and leaves the stages as they are", async () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop });
    const children = mount(loop, group, ["a", "b", "c"]);
    settleMount(loop);

    const first = group.play({ y: OPEN }, { stagger: 40 });
    loop.advance(4 * FRAME_MS);
    const travelling = valueAt(children, 0);
    const heldBefore = valueAt(children, 2);

    group.dispose();
    expect(group.settled).toBe(true);
    await expect(first).resolves.toBeUndefined();

    loop.advance(1000);
    // The held child was never given a target, so it is exactly where it was; the two that
    // were released finish their own travel, because the stage, not the group, owns it.
    expect(valueAt(children, 2)).toBe(heldBefore);
    expect(children[2]?.element.style.transform).toBe("translate3d(0px, 240px, 0px)");
    expect(valueAt(children, 0)).toBe(OPEN);
    expect(valueAt(children, 1)).toBe(OPEN);
    expect(travelling).toBeGreaterThan(OPEN);

    // Nothing is left asking for frames once the stages are at rest.
    const frames = loop.stats.frames;
    loop.advance(1000);
    expect(loop.stats.frames).toBe(frames);

    expect(() => group.play({ y: OPEN })).toThrow(/after dispose/);
  });

  it("rejects a bad schedule, a non-finite target and a duplicated child", () => {
    const loop = createManualFrameLoop();
    const group = createGroup({ frame: loop, name: "probe" });
    const stage = createStage(createElement(), { frame: loop });
    group.add("a", stage);

    expect(() => group.add("a", stage)).toThrow(/already in the group/);
    expect(() => group.targetOf("missing", "y")).toThrow(/no child "missing"/);
    expect(() => group.play({ y: OPEN }, { stagger: -1 })).toThrow(RangeError);
    expect(() => group.play({ y: OPEN }, { delay: Number.NaN })).toThrow(RangeError);
    expect(() =>
      group.play({ y: OPEN }, { direction: "sideways" as unknown as GroupDirection }),
    ).toThrow(RangeError);
    expect(() => group.play({ y: Number.POSITIVE_INFINITY })).toThrow(RangeError);

    group.dispose();
    expect(() => group.add("b", stage)).toThrow(/after dispose/);
  });
});

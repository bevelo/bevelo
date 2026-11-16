import { useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import { createGroup, createStage } from "@ui-kit/motion";
import type { Group, GroupDirection, GroupPlayOptions, Policy, Stage } from "@ui-kit/motion";
import type { Experiment } from "../types";

// A group is a schedule, not a second animation system: every card keeps its own stage,
// tracks and policy, and the only thing the group owns is *when* a card's intent is
// allowed to change. That is why the intent below reads group.targetOf(...) — while a
// card is being held, the gate answers undefined and the card keeps its rest value.

interface CardDefinition {
  readonly id: string;
  readonly index: string;
  readonly title: string;
  readonly note: string;
}

const CARDS: readonly CardDefinition[] = [
  { id: "a", index: "01", title: "Tide", note: "a spring, not a curve" },
  { id: "b", index: "02", title: "Ember", note: "velocity survives a retarget" },
  { id: "c", index: "03", title: "Glade", note: "one stage per card" },
  { id: "d", index: "04", title: "Dusk", note: "the gate opens per slot" },
  { id: "e", index: "05", title: "Frost", note: "held children do not move" },
  { id: "f", index: "06", title: "Linen", note: "time is frames, not timers" },
  { id: "g", index: "07", title: "Moss", note: "a replay retargets" },
  { id: "h", index: "08", title: "Ochre", note: "the group settles when all land" },
  { id: "i", index: "09", title: "Slate", note: "policies stay per track" },
];

/** Where a card goes when it is listed, and where it rests while the group holds it. */
const SHOWN = { y: 0, opacity: 1, scale: 1 } as const;
const REST = { y: 56, opacity: 0, scale: 0.94 } as const;

const MOVE: Policy = { type: "spring", stiffness: 380, damping: 30 };
const FADE: Policy = { type: "tween", durationMs: 280, ease: "easeOut" };

const DIRECTIONS: readonly { readonly value: GroupDirection; readonly label: string }[] = [
  { value: "forward", label: "Forward" },
  { value: "center", label: "From the centre" },
  { value: "reverse", label: "Reverse" },
];

/** How long the replay waits before it interrupts itself: long enough to be mid-stagger. */
const INTERRUPT_AFTER_MS = 180;

function Demo(): JSX.Element {
  const [direction, setDirection] = useState<GroupDirection>("forward");
  const [status, setStatus] = useState("playing in");
  const [replays, setReplays] = useState(0);
  const [retargeted, setRetargeted] = useState(false);

  const elements = useRef(new Map<string, HTMLElement>());
  const refCache = useRef(new Map<string, (element: HTMLElement | null) => void>());
  const engineRef = useRef<{ readonly loop: FrameLoop; readonly group: Group } | null>(null);
  const directionRef = useRef<GroupDirection>(direction);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    const loop = createFrameLoop();
    const group = createGroup({ frame: loop, name: "grid" });
    const stages: Stage[] = [];
    for (const card of CARDS) {
      const element = elements.current.get(card.id);
      if (element === undefined) continue;
      const stage = createStage(element, { frame: loop, name: card.id });
      stages.push(stage);
      // add() first: the first track reads targetOf() while it is being registered, and a
      // child the group has never heard of would throw there.
      group.add(card.id, stage);
      stage.track({
        name: "y",
        role: "transform",
        policy: MOVE,
        // The fallback is the *held* value, which is what keeps a child that has not been
        // released yet exactly where it is instead of animating to the last known target.
        intent: () => group.targetOf(card.id, "y") ?? REST.y,
      });
      stage.track({
        name: "opacity",
        role: "opacity",
        policy: FADE,
        intent: () => group.targetOf(card.id, "opacity") ?? REST.opacity,
      });
      stage.track({
        name: "scale",
        role: "scale",
        policy: MOVE,
        intent: () => group.targetOf(card.id, "scale") ?? REST.scale,
      });
    }
    engineRef.current = { loop, group };
    void group.play(SHOWN, { stagger: 55, direction: directionRef.current }).then(() => setStatus("settled"));
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      engineRef.current = null;
      for (const stage of stages) stage.dispose();
      group.dispose();
      loop.dispose();
    };
  }, []);

  /**
   * Replay proves the interruption rule: a play while one is in flight retargets every
   * child. The first play sends the cards back to their rest values, the second — 180 ms
   * later, while the stagger is still releasing — sends them out again. Cards already
   * travelling re-segment from (value, velocity); cards still held take the new schedule.
   * Queuing would look identical here only if it were invisible, which it is not.
   */
  const replay = (): void => {
    const engine = engineRef.current;
    if (engine === null) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    const play: GroupPlayOptions = { stagger: 60, direction: directionRef.current };
    setStatus("first play: returning to rest");
    void engine.group.play(REST, play);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setStatus("second play: replacing it mid-flight");
      void engine.group.play(SHOWN, play).then(() => setStatus("landed"));
      setRetargeted(engine.group.interrupted);
    }, INTERRUPT_AFTER_MS);
    setReplays((count) => count + 1);
  };

  const elementRefFor = (id: string): ((element: HTMLElement | null) => void) => {
    const cached = refCache.current.get(id);
    if (cached !== undefined) return cached;
    const callback = (element: HTMLElement | null): void => {
      if (element === null) {
        elements.current.delete(id);
        return;
      }
      elements.current.set(id, element);
    };
    refCache.current.set(id, callback);
    return callback;
  };

  return (
    <div data-example="motion-stagger">
      <div data-slot="m-controls">
        <div data-slot="m-segmented" role="group" aria-label="Stagger direction">
          {DIRECTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              data-slot="m-segment"
              aria-pressed={direction === option.value}
              onClick={() => setDirection(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button type="button" data-slot="m-action" onClick={replay}>
          Replay
        </button>
      </div>
      <ul data-slot="m-grid">
        {CARDS.map((card) => (
          <li key={card.id} data-slot="m-cell">
            <article ref={elementRefFor(card.id)} data-slot="m-card">
              <span data-slot="m-index">{card.index}</span>
              <h3 data-slot="m-title">{card.title}</h3>
              <p data-slot="m-note">{card.note}</p>
            </article>
          </li>
        ))}
      </ul>
      <p data-slot="m-status" aria-live="polite">
        {status} · replays {replays} · last replay {retargeted ? "replaced the play in flight" : "ran clean"}
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-stagger",
  group: "motion",
  title: "A list that arrives together",
  blurb: "Nine cards enter on one schedule; the direction changes who starts first, and a replay interrupts itself.",
  tryThis: [
    "Replay and watch the second play cut into the first",
    "Switch to reverse, then replay",
    "Switch to from the centre and replay",
  ],
  uses: ["createGroup", "createStage", "group.play", "group.targetOf"],
  Component: Demo,
};

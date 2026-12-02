import { useEffect, useRef, type JSX } from "react";
import { createFrameLoop } from "@bevelo/runtime";
import { createInView, createStage } from "@bevelo/motion";
import type { Policy, Stage } from "@bevelo/motion";
import type { Experiment } from "../types";

// Motion's whileInView gallery: a grid of cards that each rise, fade and settle
// as they cross into the scroller — and fold back when they leave, because
// whileInView is bidirectional by default. This is the dev/html `view-*`
// surface reduced to its signature: per-element in-view answers driving
// per-element stages, with a stagger on the way in.
//
// The stagger is a timer cascade on the in-view answer, not a policy feature:
// each card's intent reads a `shown` flag, and the flag flips index*70ms after
// its element reports visible. Exit is immediate — Motion's own galleries
// stagger the entrance and let the exit be the same tween without the wait.

const ENTER: readonly Policy[] = [
  { type: "spring", stiffness: 340, damping: 30 }, // y
  { type: "spring", stiffness: 300, damping: 30 }, // scale
  { type: "tween", durationMs: 480, ease: "easeOut" }, // opacity
];

const STAGGER_MS = 70;

const CARDS: readonly { title: string; note: string }[] = [
  { title: "Orbit", note: "a spring that never quite arrives" },
  { title: "Loom", note: "threads pulled through one frame loop" },
  { title: "Prism", note: "three channels, one intent" },
  { title: "Drift", note: "scroll is a read, not a write" },
  { title: "Ember", note: "a tween with somewhere to be" },
  { title: "Halo", note: "scale around the element's own centre" },
  { title: "Quarry", note: "measured before, measured after" },
  { title: "Marrow", note: "the bone under the animation" },
  { title: "Tide", note: "in and out on the same answer" },
  { title: "Cinder", note: "what is left when motion stops" },
  { title: "Vale", note: "a valley between two peaks" },
  { title: "Onyx", note: "dark until it is lit" },
];

function Demo(): JSX.Element {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const grid = gridRef.current;
    if (scroller === null || grid === null) return;

    const loop = createFrameLoop();
    const stages: Stage[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const disposers: (() => void)[] = [];
    /** Per-card shown flag: the intent reads it, the subscription writes it. */
    const shown = new Map<Element, boolean>();
    const pending = new Map<Element, ReturnType<typeof setTimeout>>();

    const cards = [...grid.querySelectorAll<HTMLElement>('[data-slot="m-view-card"]')];
    cards.forEach((card, index) => {
      shown.set(card, false);
      const stage = createStage(card, { frame: loop, name: "inview:" + index });
      stages.push(stage);
      stage.track({
        name: "opacity",
        role: "opacity",
        policy: ENTER[2] ?? { type: "instant" },
        intent: () => (shown.get(card) ? 1 : 0),
      });
      stage.track({
        name: "y",
        role: "transform",
        policy: ENTER[0] ?? { type: "instant" },
        intent: () => (shown.get(card) ? 0 : 34),
      });
      stage.track({
        name: "scale",
        role: "scale",
        policy: ENTER[1] ?? { type: "instant" },
        intent: () => (shown.get(card) ? 1 : 0.92),
      });
      // Paint the hidden state now: a card below the fold whose in-view answer
      // never changes would otherwise keep its CSS opacity until its first
      // frame, which is the flash this request exists to prevent.
      stage.request();

      const inView = createInView(card, {
        frame: loop,
        once: false,
        margin: "0px 0px -8% 0px",
      });
      const stop = inView.subscribe((visible) => {
        const waiting = pending.get(card);
        if (waiting !== undefined) {
          clearTimeout(waiting);
          pending.delete(card);
        }
        if (!visible) {
          // Leaving is not staggered: the cascade belongs to the entrance.
          shown.set(card, false);
          stage.request();
          return;
        }
        const timer = setTimeout(() => {
          pending.delete(card);
          shown.set(card, true);
          stage.request();
        }, index * STAGGER_MS);
        pending.set(card, timer);
        timers.push(timer);
      });
      disposers.push(stop, () => inView.dispose());
    });

    return () => {
      for (const timer of timers) clearTimeout(timer);
      for (const dispose of disposers) dispose();
      for (const stage of stages) stage.dispose();
      loop.dispose();
    };
  }, []);

  return (
    <div data-example="motion-inview">
      <p data-slot="m-note">
        Twelve cards in a short scroller — scroll down and they rise in one after another; scroll
        back up and they fold away. Each card answers for itself.
      </p>
      <div ref={scrollerRef} data-slot="m-view-scroller" tabIndex={0} aria-label="Card gallery">
        <div ref={gridRef} data-slot="m-view-grid">
          {CARDS.map((card, index) => (
            <div key={card.title} data-slot="m-view-card" data-index={index}>
              <span data-slot="m-view-index">{String(index + 1).padStart(2, "0")}</span>
              <strong data-slot="m-view-title">{card.title}</strong>
              <span data-slot="m-view-note">{card.note}</span>
            </div>
          ))}
        </div>
        <div data-slot="m-view-tail" />
      </div>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-inview",
  group: "motion",
  title: "Cards that arrive when you scroll to them",
  blurb:
    "Motion's whileInView gallery: each card fades, rises and settles as it crosses into view, staggers behind its neighbours, and folds back on the way out.",
  tryThis: [
    "Scroll the panel down slowly — the cards arrive one after another",
    "Scroll back up: they leave without the stagger",
    "Flick to the bottom, then back to the top",
  ],
  uses: ["createInView", "createStage"],
  Component: Demo,
};

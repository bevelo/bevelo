import { useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop } from "@bevelo/runtime";
import { createInView, createScrollSource, createStage } from "@bevelo/motion";
import type { Policy, Stage } from "@bevelo/motion";
import type { Experiment } from "../types";

// Scroll is state the engine does not own: createScrollSource samples the position once per
// frame and every intent that wants it reads the same number. A progress bar, a collapsing
// header and a rotating card are then three intents over one source, not three listeners.
//
// In-view is the same shape the other way round: a boolean the host reads, with a
// subscription for the one render that has to show it.

const SETTLE: Policy = { type: "spring", stiffness: 520, damping: 38 };
const COLLAPSE: Policy = { type: "spring", stiffness: 380, damping: 32 };
const REVEAL: Policy = { type: "tween", durationMs: 620, ease: "easeOut" };

const PARAGRAPHS: readonly string[] = [
  "The scroll position is sampled in the read pass, once, not from the scroll handler. A handler that wrote a value would already be a frame late by the time the stage sampled it.",
  "The source asks for a frame only while the position is still changing, so a settled page stops spending frames. The engine is demand driven, and scroll is demand like any other.",
  "Every intent reading scroll.progress reads the same sample. The bar, the header and the card cannot disagree about where the page is, because there is one number.",
  "A policy still applies: the bar follows 1:1 with an instant segment, while the header smooths on a stiff spring and lags its own tween by two frames.",
  "The card's rotation is an intent, not a scroll listener. It has no idea scroll exists; it reads progress the same way it would read a hover flag.",
  "What scroll does not do is own a value the engine can write twice. The source is read-only; a track is still the only thing that writes the element.",
];

function Demo(): JSX.Element {
  const [revealed, setRevealed] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const revealRef = useRef<HTMLDivElement | null>(null);
  const readoutRef = useRef<HTMLOutputElement | null>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const bar = barRef.current;
    const header = headerRef.current;
    const card = cardRef.current;
    const reveal = revealRef.current;
    const readout = readoutRef.current;
    if (scroller === null || bar === null || header === null || card === null || reveal === null) return;

    const loop = createFrameLoop();
    const scroll = createScrollSource({ frame: loop, container: scroller, axis: "y", name: "feed" });
    const stages: Stage[] = [];

    // The progress bar: one scaleX, instant, so it is the sample rather than a smoothed
    // version of it. The transform-origin is CSS, because it is not animatable here.
    const barStage = createStage(bar, { frame: loop, name: "bar" });
    stages.push(barStage);
    barStage.track({ name: "scaleX", role: "scale", policy: { type: "instant" }, intent: () => scroll.progress });

    // The header collapses on a spring, so it lags the bar by a couple of frames. That is
    // the policy doing the smoothing; the intent is still just "where is the page".
    const headerStage = createStage(header, { frame: loop, name: "header" });
    stages.push(headerStage);
    headerStage.track({ name: "y", role: "transform", policy: COLLAPSE, intent: () => -scroll.progress * 46 });
    headerStage.track({
      name: "opacity",
      role: "opacity",
      policy: COLLAPSE,
      intent: () => 1 - scroll.progress * 0.55,
    });

    // A card that rotates as the page moves. Same source, different intent: the reader can
    // see that both are readings of one number rather than two scroll handlers.
    const cardStage = createStage(card, { frame: loop, name: "card" });
    stages.push(cardStage);
    cardStage.track({
      name: "rotate",
      role: "transform",
      policy: SETTLE,
      intent: () => scroll.progress * 180,
    });
    cardStage.track({
      name: "scale",
      role: "scale",
      policy: SETTLE,
      intent: () => 1 - scroll.progress * 0.18,
    });

    // In-view: the browser's own IntersectionObserver when it has one, a per-frame rect
    // check when it does not. "once" makes the answer final, so the row cannot flicker.
    const inView = createInView(reveal, { frame: loop, once: true, margin: "0px 0px -12% 0px" });
    const revealStage = createStage(reveal, { frame: loop, name: "reveal" });
    stages.push(revealStage);
    revealStage.track({
      name: "opacity",
      role: "opacity",
      policy: REVEAL,
      intent: () => (inView.inView ? 1 : 0),
    });
    revealStage.track({
      name: "y",
      role: "transform",
      policy: SETTLE,
      intent: () => (inView.inView ? 0 : 28),
    });
    const stopInView = inView.subscribe((value) => {
      setRevealed(value);
      revealStage.request();
    });

    // The numeric readout is a write-beat job, not React state: a scroll-linked number that
    // re-rendered the panel would be sixty renders a second for one line of text.
    const stopReadout = loop.job({
      kind: "write",
      beat: "write",
      name: "feed:readout",
      run: (): void => {
        if (readout === null) return;
        const text =
          String(Math.round(scroll.progress * 100)) +
          "% · " +
          String(Math.round(scroll.y)) +
          " / " +
          String(Math.round(scroll.length)) +
          " px";
        if (readout.textContent !== text) readout.textContent = text;
      },
    });

    return () => {
      stopInView();
      stopReadout();
      inView.dispose();
      scroll.dispose();
      for (const stage of stages) stage.dispose();
      loop.dispose();
    };
  }, []);

  return (
    <div data-example="motion-scroll">
      <div data-slot="m-meter">
        <div data-slot="m-meter-track">
          <div ref={barRef} data-slot="m-meter-fill" />
        </div>
        <output ref={readoutRef} data-slot="m-readout">
          0% · 0 / 0 px
        </output>
      </div>
      <div ref={scrollerRef} data-slot="m-scroller" tabIndex={0} aria-label="Scrollable article">
        <div ref={headerRef} data-slot="m-header">
          <strong data-slot="m-header-title">Position, not a listener</strong>
          <span data-slot="m-header-note">one sample per frame, read by three intents</span>
        </div>
        <div data-slot="m-copy">
          {PARAGRAPHS.map((text) => (
            <p key={text.slice(0, 24)} data-slot="m-paragraph">
              {text}
            </p>
          ))}
        </div>
        <div ref={cardRef} data-slot="m-card">
          <span data-slot="m-card-kicker">driven</span>
          <strong data-slot="m-card-title">rotate = progress x 180</strong>
        </div>
        <div data-slot="m-tail" />
        <div ref={revealRef} data-slot="m-reveal">
          <span data-slot="m-reveal-kicker">in view</span>
          <strong data-slot="m-reveal-title">Revealed once, then left alone</strong>
          <span data-slot="m-reveal-note">createInView resolves this on the frame it becomes visible</span>
        </div>
      </div>
      <p data-slot="m-note" aria-live="polite">
        The reveal has {revealed ? "fired" : "not fired"} · scroll the panel, then scroll back
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-scroll",
  group: "motion",
  title: "Scroll that drives the page",
  blurb: "One sampled scroll position drives a bar, a collapsing header and a rotating card; a row at the bottom reveals once.",
  tryThis: [
    "Scroll the panel slowly and watch the header lag the bar",
    "Scroll to the bottom, then back: the revealed row stays revealed",
    "Drag the panel's scrollbar quickly and stop",
  ],
  uses: ["createScrollSource", "createInView", "createStage"],
  Component: Demo,
};

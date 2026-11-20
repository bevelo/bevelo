import { useCallback, useEffect, useRef, useState, type JSX, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@ui-kit/react";
import type { Experiment } from "../types";

// The material half of the effects group: surfaces whose look is the demonstration.
// Buttons, corners, pages, bubbles, a tilt card and a shockwave — each one a small
// machine written the way a host writes it: props in, DOM and CSS out.

/* ------------------------------------------------------------------ */
/* Skeuomorphic buttons — the five tactile variants on the kit Button. */
/* ------------------------------------------------------------------ */

function SkeuoButtons(): JSX.Element {
  return (
    <div data-example="fx-buttons" data-slot="fx-row">
      <Button label="Primary" variant="primary" />
      <Button label="Secondary" variant="secondary" />
      <Button label="Tertiary" variant="tertiary" />
      <Button label="Ghost" variant="ghost" />
      <Button label="Text" variant="text" />
    </div>
  );
}

export const skeuoButtons: Experiment = {
  id: "fx-buttons",
  group: "effects",
  title: "Skeuomorphic buttons",
  blurb: "Five tactile key faces — gradient, edge, inset highlight, two-level shadow — plus ghost and text, all press-feedback by material.",
  tryThis: ["Press and hold each variant: the surface drops a pixel while the shadow collapses and the ink settles last."],
  uses: ["Button data-variant material", "--ui-btn-* tokens", "--ui-duration-press-*"],
  Component: SkeuoButtons,
};

/* ------------------------------------------------------------------ */
/* Continuous corners — superellipse where supported, radius elsewhere. */
/* ------------------------------------------------------------------ */

function Corners(): JSX.Element {
  return (
    <div data-example="fx-corners" data-slot="fx-row">
      <div data-slot="fx-corner-card" data-shape="radius">
        <strong>border-radius</strong>
        <span>The fallback every engine already draws.</span>
      </div>
      <div data-slot="fx-corner-card" data-shape="squircle">
        <strong>corner-shape</strong>
        <span>superellipse(1.25) where supported; identical box otherwise.</span>
      </div>
      <div data-slot="fx-corner-nested">
        <div data-slot="fx-corner-inner">
          <span>Nested radii stay concentric.</span>
        </div>
      </div>
    </div>
  );
}

export const continuousCorners: Experiment = {
  id: "fx-corners",
  group: "effects",
  title: "Continuous corners",
  blurb: "Squarer-than-round corners via corner-shape: superellipse, with border-radius as the universal fallback and nested radii kept concentric.",
  tryThis: ["Compare the two cards — the squircle reads firmer at the same radius token."],
  uses: ["corner-shape: superellipse", "--ui-radius-* tokens"],
  Component: Corners,
};

/* ------------------------------------------------------------------ */
/* Book cards — a cover fanning four pages open on the left spine.      */
/* ------------------------------------------------------------------ */

const BOOK_TITLES = ["Field Notes", "Type Specimen", "Grid Systems", "Motion Studies"];

function BookCards(): JSX.Element {
  return (
    <div data-example="fx-book-cards" data-slot="fx-row">
      {BOOK_TITLES.map((title) => (
        <div key={title} data-slot="fx-book" tabIndex={0}>
          <div data-slot="fx-book-cover">
            <span>{title}</span>
          </div>
          {[0, 1, 2, 3].map((layer) => (
            <div key={layer} data-slot="fx-book-page" data-layer={layer} />
          ))}
          <div data-slot="fx-book-back" />
        </div>
      ))}
    </div>
  );
}

export const bookCards: Experiment = {
  id: "fx-book-cards",
  group: "effects",
  title: "Book cards",
  blurb: "A cover hinged on the left spine fans four page layers open — each layer a step further and a beat later, all transforms, no layout motion.",
  tryThis: ["Hover or Tab to each card: the pages peel in sequence, then settle back.", "Try prefers-reduced-motion: the fan becomes a small lift and shadow crossfade."],
  uses: ["CSS 3D transforms", "transition-delay per layer", "prefers-reduced-motion"],
  Component: BookCards,
};

/* ------------------------------------------------------------------ */
/* Message bubbles — six materials, each with its own motion.           */
/* ------------------------------------------------------------------ */

const BUBBLES: ReadonlyArray<{ material: string; from: "them" | "me"; text: string }> = [
  { material: "paper", from: "them", text: "Solid surface, quietest of the six." },
  { material: "glass", from: "me", text: "Backdrop blur over whatever is behind." },
  { material: "tint", from: "them", text: "A soft wash of the accent family." },
  { material: "outline", from: "me", text: "Border only — no fill at all." },
  { material: "gradient", from: "them", text: "Two stops, top-lit like the buttons." },
  { material: "elevated", from: "me", text: "Raised on a real drop shadow." },
];

function Bubbles(): JSX.Element {
  return (
    <div data-example="fx-bubbles" data-slot="fx-thread">
      {BUBBLES.map((bubble, index) => (
        <div
          key={bubble.material}
          data-slot="fx-bubble"
          data-material={bubble.material}
          data-from={bubble.from}
          style={{ animationDelay: `${index * 60}ms` }}
        >
          <span data-slot="fx-bubble-tag">{bubble.material}</span>
          {bubble.text}
        </div>
      ))}
    </div>
  );
}

export const messageBubbles: Experiment = {
  id: "fx-bubbles",
  group: "effects",
  title: "Message bubbles",
  blurb: "Six bubble materials — paper, glass, tint, outline, gradient, elevated — each arriving with its own small motion.",
  tryThis: ["Reload to replay the arrivals: incoming slides and fades, outgoing pops.", "Switch theme: glass and tint read differently against each palette."],
  uses: ["--ui-glass-* tokens", "backdrop-filter", "data-material variants"],
  Component: Bubbles,
};

/* ------------------------------------------------------------------ */
/* Holographic card — pointer tilt on a spring, click flips 180°.       */
/* ------------------------------------------------------------------ */

const TILT_MAX = 12;
const SPRING = { stiffness: 140, damping: 15 };

function HoloCard(): JSX.Element {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const tilt = useRef({ x: 0, y: 0, vx: 0, vy: 0, raf: 0, hovering: false });
  const flippedRef = useRef(false);
  const [flipped, setFlipped] = useState(false);
  flippedRef.current = flipped;

  const apply = useCallback(() => {
    const el = cardRef.current;
    const s = tilt.current;
    if (el === null) return;
    el.style.transform = `perspective(800px) rotateX(${s.x.toFixed(2)}deg) rotateY(${s.y.toFixed(2)}deg)`;
    // Semi-implicit spring toward zero: stiffness pulls, damping bleeds.
    const dt = 1 / 60;
    s.vx += (-SPRING.stiffness * s.x - SPRING.damping * s.vx) * dt * 0.06;
    s.vy += (-SPRING.stiffness * s.y - SPRING.damping * s.vy) * dt * 0.06;
    s.x += s.vx;
    s.y += s.vy;
    const settled = Math.abs(s.x) < 0.05 && Math.abs(s.y) < 0.05 && Math.abs(s.vx) < 0.05 && Math.abs(s.vy) < 0.05;
    if (settled) {
      s.x = 0;
      s.y = 0;
      s.vx = 0;
      s.vy = 0;
      el.style.transform = "";
      // Hand the transform back to the CSS sway once the spring has landed.
      if (!s.hovering) el.removeAttribute("data-tilting");
      s.raf = 0;
      return;
    }
    s.raf = requestAnimationFrame(apply);
  }, []);

  const kick = useCallback(() => {
    if (tilt.current.raf === 0) tilt.current.raf = requestAnimationFrame(apply);
  }, [apply]);

  useEffect(() => () => cancelAnimationFrame(tilt.current.raf), []);

  const markTilting = (): void => {
    // data-tilting hands the transform to JS: the infinite sway animation would
    // otherwise win the cascade over the inline style forever.
    cardRef.current?.setAttribute("data-tilting", "");
  };

  const onMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === "touch" || flippedRef.current) return;
    tilt.current.hovering = true;
    markTilting();
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    tilt.current.y = px * TILT_MAX * 2;
    tilt.current.x = -py * TILT_MAX * 2;
    kick();
  };

  const onLeave = (): void => {
    tilt.current.hovering = false;
    tilt.current.x = 0;
    tilt.current.y = 0;
    kick();
  };

  const flip = (): void => {
    const el = cardRef.current;
    if (el !== null) {
      // The flip is a CSS transition on transform; a live tilt would override it.
      el.style.transform = "";
      el.removeAttribute("data-tilting");
      tilt.current.x = 0;
      tilt.current.y = 0;
      tilt.current.vx = 0;
      tilt.current.vy = 0;
      if (tilt.current.raf !== 0) {
        cancelAnimationFrame(tilt.current.raf);
        tilt.current.raf = 0;
      }
    }
    setFlipped((f) => !f);
  };

  return (
    <div data-example="fx-holo-card" data-slot="fx-row">
      <div
        ref={cardRef}
        data-slot="fx-holo"
        data-flipped={flipped ? "" : undefined}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        onClick={flip}
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            flip();
          }
        }}
      >
        <div data-slot="fx-holo-face" data-face="front">
          <strong>Holo</strong>
          <span>Move to tilt · click to flip</span>
        </div>
        <div data-slot="fx-holo-face" data-face="back">
          <strong>Card</strong>
          <span>Spring stiffness 140, damping 15</span>
        </div>
      </div>
    </div>
  );
}

export const holoCard: Experiment = {
  id: "fx-holo-card",
  group: "effects",
  title: "Holographic card",
  blurb: "A tilt card on a real spring — 12° max, a 2-3° idle sway, and a 180° flip on click.",
  tryThis: ["Circle the pointer: the card trails it on a spring, then settles.", "Click or press Enter: the card flips over.", "Reduced motion removes tilt, sway and flip animation entirely."],
  uses: ["requestAnimationFrame spring", "CSS 3D transforms", "prefers-reduced-motion"],
  Component: HoloCard,
};

/* ------------------------------------------------------------------ */
/* Shockwave — a click halo with chromatic page refraction.            */
/* ------------------------------------------------------------------ */

const PALETTES = ["aurora", "halo", "frost", "spark"] as const;

function Shockwave(): JSX.Element {
  const [palette, setPalette] = useState<(typeof PALETTES)[number]>("aurora");
  const [waves, setWaves] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const nextId = useRef(0);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const burst = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const stage = stageRef.current;
    if (stage === null) return;
    const rect = stage.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const id = ++nextId.current;
    setWaves((w) => [...w, { id, x, y }]);
    window.setTimeout(() => setWaves((w) => w.filter((v) => v.id !== id)), 1000);
  };

  return (
    <div data-example="fx-shockwave" data-slot="fx-col">
      <div data-slot="fx-row">
        {PALETTES.map((name) => (
          <button
            key={name}
            type="button"
            data-slot="fx-swatch"
            data-palette={name}
            data-active={palette === name ? "" : undefined}
            onClick={() => setPalette(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        ref={stageRef}
        data-slot="fx-stage"
        data-palette={palette}
        onPointerDown={burst}
      >
        <div data-slot="fx-stage-content">
          <strong>Content area</strong>
          <span>The halo and the refraction never cover the toolbar above.</span>
        </div>
        <button type="button" data-slot="fx-burst">
          Shockwave
        </button>
        {waves.map((wave) => (
          <span
            key={wave.id}
            data-slot="fx-wave"
            style={{ left: wave.x, top: wave.y }}
            onAnimationEnd={() => setWaves((w) => w.filter((v) => v.id !== wave.id))}
          />
        ))}
      </div>
    </div>
  );
}

export const shockwave: Experiment = {
  id: "fx-shockwave",
  group: "effects",
  title: "Shockwave glow",
  blurb: "A 1s halo on click plus a brief chromatic separation of the content beneath — four palettes, content area only.",
  tryThis: ["Click anywhere on the stage: the ring expands and the layer beneath splits red/blue for a beat.", "Reduced motion fades the halo in place with no distortion."],
  uses: ["CSS keyframes", "data-palette variants", "pointer coordinates"],
  Component: Shockwave,
};

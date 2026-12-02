import { useState, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// SVG-path from the motion repo: a checkbox drawn entirely in SVG — a rounded
// box path that swells on hover and presses down, two tick paths that draw
// themselves on check, and the whole thing driven by variant labels propagated
// from the motion.svg down to the paths.
//
// Four bridge gaps shape the port, stated because they are easy to trip:
//   - `custom` is refused, so the tick's `pressed: (isChecked) => ...` dynamic
//     variant is gone.
//   - Gesture variant labels resolve against the element's OWN bag (GAPS.7):
//     the reference's whileHover/whileTap on the <svg> would never reach the
//     paths, so they live on the box path — the only child with hover/pressed
//     entries.
//   - `pathLength` as an animated channel needs the element's getTotalLength(),
//     which jsdom and a server render do not have — the stage refuses the
//     track outright rather than guess a length, and no motion.* prop can pass
//     one in. (The bare `pathLength` prop compat-svg uses is only the SVG hint
//     attribute; it never becomes a draw track.) The tick's draw is therefore
//     a `d` morph: the collapsed path and the full checkmark share one command
//     structure, so the value lanes interpolate every coordinate and the tick
//     grows out of its start point — the same text-through-the-lanes mechanism
//     compat-animation-values uses for boxShadow and filter.
//   - The svg itself needs a variants bag even though it animates nothing: its
//     animate is a LABEL, and a label resolves against a bag — empty entries
//     are the honest "the name passes through, the children do the work".

// The box outline: hover swells and fattens the stroke, press squashes it,
// checked/unchecked own the stroke colour — and the origin pair, so `scale`
// turns about the box's centre (220,220 in the 440 viewBox) rather than the
// user-space origin. originX/originY are constant in both resting states, so
// the gesture snapshot inherits them per-property while it swaps scale.
const BOX_VARIANTS = {
  hover: { scale: 1.05, strokeWidth: 60 },
  pressed: { scale: 0.95, strokeWidth: 35 },
  checked: { stroke: "#FF008C", originX: 220, originY: 220 },
  unchecked: { stroke: "#ddd", originX: 220, originY: 220 },
};

// The tick's two path spellings, identical command structure so the six
// coordinate lanes interpolate: collapsed is every point parked on the path's
// start, drawn is the checkmark itself.
const TICK_DRAWN = "M 0 128.666 L 128.658 257.373 L 341.808 0";
const TICK_COLLAPSED = "M 0 128.666 L 0 128.666 L 0 128.666";

// The tick: `d` morphs on a slower clock while `opacity` runs a shorter one —
// the reference's useTransform(pathLength, [0.1, 0.3], [0, 1]) approximation,
// opacity saturating a third of the way through the draw in both directions.
const TICK_VARIANTS = {
  checked: {
    d: TICK_DRAWN,
    opacity: 1,
    transition: {
      d: { duration: 0.5, ease: "easeOut" as const },
      opacity: { duration: 0.25, ease: "easeOut" as const },
    },
  },
  unchecked: {
    d: TICK_COLLAPSED,
    opacity: 0,
    transition: {
      d: { duration: 0.4, ease: "easeIn" as const },
      opacity: { duration: 0.2, ease: "easeIn" as const },
    },
  },
};

const BOX_PATH =
  "M 72 136 C 72 100.654 100.654 72 136 72 L 304 72 C 339.346 72 368 100.654 368 136 L 368 304 C 368 339.346 339.346 368 304 368 L 136 368 C 100.654 368 72 339.346 72 304 Z";

function Demo(): JSX.Element {
  const [isChecked, setIsChecked] = useState(false);

  return (
    <div data-example="compat-svg-checkbox">
      <div
        style={{
          display: "grid",
          placeItems: "center",
          border: "1px solid #334155",
          borderRadius: 12,
          padding: 20,
          background: "#020617",
        }}
      >
        <motion.svg
          data-slot="svg-checkbox"
          width="300"
          height="300"
          viewBox="0 0 440 440"
          initial={false}
          animate={isChecked ? "checked" : "unchecked"}
          variants={{ checked: {}, unchecked: {} }}
          onClick={() => setIsChecked((v) => !v)}
          style={{ cursor: "pointer", display: "block" }}
        >
          {/* The box outline carries the gesture labels itself: whileHover and
              whileTap resolve against THIS element's bag, so "hover"/"pressed"
              live here and nowhere else. */}
          <motion.path
            data-slot="svg-box"
            d={BOX_PATH}
            fill="transparent"
            strokeWidth={50}
            stroke="#ddd"
            variants={BOX_VARIANTS}
            whileHover="hover"
            whileTap="pressed"
          />
          {/* Two ticks, offset and rotated by their static transform attribute
              — neither animates a transform channel, so the attribute survives
              untouched. Both adopt the parent's "checked"/"unchecked" label and
              morph their `d` together. */}
          <motion.path
            data-slot="svg-tick-back"
            d={TICK_COLLAPSED}
            transform="translate(54.917 88.332) rotate(-4 170.904 128.687)"
            fill="transparent"
            strokeWidth="65"
            stroke="hsl(0, 0%, 100%)"
            strokeLinecap="round"
            strokeLinejoin="round"
            variants={TICK_VARIANTS}
          />
          <motion.path
            data-slot="svg-tick-front"
            d={TICK_COLLAPSED}
            transform="translate(54.917 68.947) rotate(-4 170.904 128.687)"
            fill="transparent"
            strokeWidth="65"
            stroke="#7700FF"
            strokeLinecap="round"
            strokeLinejoin="round"
            variants={TICK_VARIANTS}
          />
        </motion.svg>
      </div>

      <p className="muted">
        Click to check: the svg's <code>animate</code> label propagates to every path whose own bag
        defines it — the box swaps <code>stroke</code> while <code>scale</code>/
        <code>strokeWidth</code> answer hover and press on their own variant labels, pivoting on{" "}
        <code>originX/originY</code>. Both ticks morph <code>d</code> from a collapsed point to the
        checkmark — six coordinate lanes interpolating as CSS text — while{" "}
        <code>opacity</code> saturates a third of the way through on its own shorter clock.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-svg-checkbox",
  group: "compat",
  title: "SVG checkbox: variants, gestures, path morph",
  blurb:
    "The motion repo's SVG-path example — a checkbox whose box swells on hover, presses down, and whose ticks draw on via a d-attribute morph under variant labels propagated from motion.svg.",
  tryThis: [
    "Click the box: the stroke flips colour and the tick grows out of its start point",
    "Hover the outline: it swells 5% and fattens its stroke about the box centre",
    "Press and hold: it squashes to 0.95 with a thinner stroke, then springs back",
    "Uncheck mid-draw: the coordinates travel back and opacity holds to the last third",
  ],
  uses: [
    "motion.svg / motion.path SVG stage",
    "variant label propagation from parent animate",
    "whileHover/whileTap variant labels on the owning element",
    "d as an animating SVG attribute (path-data text through value lanes)",
    "per-property transition map inside a variant",
    "originX/originY transform pivot",
    "static transform attribute coexistence",
  ],
  Component: Demo,
};

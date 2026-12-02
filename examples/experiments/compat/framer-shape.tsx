import { useState, type JSX } from "react";
import { AnimatePresence, motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// The same engine, written in the props a framer-motion host already has on disk.
//
// The point of the experiment is that nothing in the component below knows the engine
// exists: `initial` and `animate` are two targets, `variants` is a named bag of them, and
// `whileHover` comes from the gesture state without a React render. What a reader should
// take away is that this is *the same stage* underneath, so the two styles can be mixed in
// one app — and where the bridge stops (its GAPS list) is where the engine's own API takes
// over.

const list = {
  hidden: { opacity: 0, y: 12 },
  shown: { opacity: 1, y: 0 },
};

function Demo(): JSX.Element {
  const [shown, setShown] = useState(true);
  const [chips, setChips] = useState<string[]>(["alpha", "beta", "gamma", "delta"]);

  return (
    <div data-example="compat-framer-shape">
      <div className="row" data-slot="c-controls">
        <button type="button" onClick={() => setShown((value) => !value)}>
          {shown ? "Hide the cards" : "Show the cards"}
        </button>
        <button
          type="button"
          onClick={() => setChips((current) => (current.length === 0 ? ["alpha", "beta"] : []))}
        >
          {chips.length === 0 ? "Add two chips" : "Clear the chips"}
        </button>
      </div>

      <motion.ul
        data-slot="c-cards"
        variants={list}
        initial="hidden"
        animate={shown ? "shown" : "hidden"}
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
      >
        {["First", "Second", "Third"].map((label) => (
          <motion.li
            key={label}
            data-slot="c-card"
            variants={list}
            whileHover={{ y: -4, scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            style={{ padding: "12px 14px", borderRadius: 10, listStyle: "none" }}
          >
            {label}
          </motion.li>
        ))}
      </motion.ul>

      <div data-slot="c-chips">
        <AnimatePresence mode="sync">
          {chips.map((chip) => (
            <motion.button
              key={chip}
              type="button"
              data-slot="c-chip"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ type: "tween", duration: 0.22 }}
              onClick={() => setChips((current) => current.filter((entry) => entry !== chip))}
            >
              {chip}
            </motion.button>
          ))}
        </AnimatePresence>
      </div>

      <p className="muted" data-slot="c-footnote">
        The cards are one <code>motion.ul</code> with a variant; the chips are an{" "}
        <code>AnimatePresence</code>, so a removed chip stays mounted until its exit settles.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-framer-shape",
  group: "compat",
  title: "framer-motion props, this engine",
  blurb:
    "initial/animate/variants/whileHover and AnimatePresence, written exactly as a framer-motion host writes them.",
  tryThis: [
    "Hover a card: it lifts without a React render",
    "Toggle the cards: the variant travels from hidden to shown",
    "Click a chip: it scales out, and stays mounted until it settles",
  ],
  uses: ["motion", "AnimatePresence", "createStage", "createPresenceList"],
  Component: Demo,
};

import { useState, type JSX } from "react";
import { AnimatePresence, motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// AnimatePresence depth: mode="wait" sequencing, variant labels with
// staggerChildren orchestration, and per-child exit transitions — the shape
// the motion repo's AnimatePresence-* examples exercise.

const LIST_VARIANTS = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

const ITEM_VARIANTS = {
  hidden: { opacity: 0, x: -24, scale: 0.92 },
  show: { opacity: 1, x: 0, scale: 1, transition: { type: "spring" as const, stiffness: 380, damping: 32 } },
  exit: { opacity: 0, x: 24, scale: 0.9, transition: { duration: 0.16, ease: "easeIn" as const } },
};

const MODES = ["sync", "wait", "popLayout"] as const;
type Mode = (typeof MODES)[number];

function Demo(): JSX.Element {
  const [items, setItems] = useState(["red", "amber", "emerald", "sky", "violet"]);
  const [mode, setMode] = useState<Mode>("sync");
  const [nextId, setNextId] = useState(6);

  const add = (): void => {
    const hues = ["rose", "cyan", "lime", "fuchsia", "orange"];
    setItems((list) => [...list, hues[nextId % hues.length] + "-" + String(nextId)]);
    setNextId((n) => n + 1);
  };
  const remove = (item: string): void => {
    setItems((list) => list.filter((entry) => entry !== item));
  };

  return (
    <div data-example="compat-presence-variants">
      <div className="row" data-slot="pv-controls">
        {MODES.map((entry) => (
          <button
            key={entry}
            type="button"
            data-slot={"pv-mode-" + entry}
            onClick={() => setMode(entry)}
            style={mode === entry ? { outline: "2px solid #6366f1" } : undefined}
          >
            mode="{entry}"
          </button>
        ))}
        <button type="button" data-slot="pv-add" onClick={add}>Add</button>
      </div>

      <motion.ul
        data-slot="pv-list"
        variants={LIST_VARIANTS}
        initial="hidden"
        animate="show"
        style={{ listStyle: "none", padding: 0, margin: "16px 0", display: "flex", flexDirection: "column", gap: 8, minHeight: 220 }}
      >
        <AnimatePresence mode={mode}>
          {items.map((item) => (
            <motion.li
              key={item}
              variants={ITEM_VARIANTS}
              initial="hidden"
              animate="show"
              exit="exit"
              data-slot="pv-item"
              onClick={() => remove(item)}
              style={{
                padding: "10px 14px",
                borderRadius: 10,
                background: "#1e293b",
                border: "1px solid #334155",
                cursor: "pointer",
              }}
            >
              {item}
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>

      <p className="muted">
        The parent staggers children through <code>staggerChildren</code>; each item runs its own
        variant labels. <code>mode="wait"</code> lets exits finish before enters start,
        <code> mode="sync"</code> overlaps them, and <code>popLayout</code> pops exiting items out
        of the flow. Click an item to remove it.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-presence-variants",
  group: "compat",
  title: "AnimatePresence modes with variant orchestration",
  blurb:
    "mode=\"wait\"/\"sync\"/\"popLayout\" over a staggerChildren parent and per-item exit variants — the AnimatePresence example family's shape.",
  tryThis: [
    "Add items: they stagger in one after another",
    "Click items to remove: watch exit overlap differ per mode",
    "Switch to wait: each exit finishes before the next enter",
    "popLayout: exiting items leave the flow immediately",
  ],
  uses: ["AnimatePresence mode", "variants", "staggerChildren", "exit variants"],
  Component: Demo,
};

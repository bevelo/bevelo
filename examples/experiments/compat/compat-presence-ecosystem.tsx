import { useState, type JSX } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, Reorder, motion } from "@bevelo/react-compat/motion";
import { DndContext } from "@bevelo/react-compat/dnd-kit";
import type { Experiment } from "../types";

// The presence + layout + ecosystem surface: popLayout exits, onRest, a
// LayoutGroup-namespaced layoutId hand-off, a Reorder list, and MotionConfig's
// isStatic — the pieces a framer-motion host reaches for together.

const EASE = { type: "tween" as const, duration: 0.28, ease: "easeOut" as const };

function Demo(): JSX.Element {
  const [cards, setCards] = useState(["one", "two", "three"]);
  const [selected, setSelected] = useState<string | null>(null);
  const [staticMode, setStaticMode] = useState(false);
  const [rests, setRests] = useState(0);

  return (
    <MotionConfig isStatic={staticMode}>
      <div data-example="compat-presence-ecosystem">
        <div className="row" data-slot="pe-controls">
          <button type="button" onClick={() => setStaticMode((v) => !v)}>
            {staticMode ? "Animations on" : "isStatic on"}
          </button>
          <span className="muted">onRest fired {rests}×</span>
        </div>

        <LayoutGroup id="cards">
          <div style={{ display: "flex", gap: 10, minHeight: 90 }} data-slot="pe-layoutids">
            <AnimatePresence mode="popLayout" onRest={() => setRests((n) => n + 1)}>
              {cards.map((card) => (
                <motion.button
                  key={card}
                  type="button"
                  layoutId={"card-" + card}
                  data-slot="pe-card"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={EASE}
                  onClick={() => setSelected(card)}
                  style={{ padding: "14px 18px", borderRadius: 12, border: "1px solid #334155", background: "#1e293b", cursor: "pointer" }}
                >
                  {card}
                </motion.button>
              ))}
            </AnimatePresence>
            {selected !== null && (
              <motion.div
                key={"detail-" + selected}
                layoutId={"card-" + selected}
                data-slot="pe-detail"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={EASE}
                style={{ padding: 16, borderRadius: 12, border: "1px solid #6366f1", background: "#312e81", minWidth: 120 }}
              >
                {selected}
              </motion.div>
            )}
          </div>
        </LayoutGroup>

        <DndContext>
          <Reorder
            axis="y"
            values={cards}
            onReorder={(next) => setCards(next)}
          >
          {cards.map((card) => (
            <div
              key={"row-" + card}
              data-value={card}
              data-slot="pe-row"
              style={{ padding: "8px 12px", marginBottom: 6, borderRadius: 8, background: "#0f172a", cursor: "grab" }}
            >
              {card}
            </div>
          ))}
          </Reorder>
        </DndContext>

        <div className="row" data-slot="pe-controls-2">
          <button type="button" onClick={() => setCards((c) => c.slice(1))}>Remove first</button>
          <button type="button" onClick={() => setCards((c) => [...c, "four" + c.length])}>Add card</button>
          <button type="button" onClick={() => setSelected(null)}>Close detail</button>
        </div>
        <p className="muted">
          Cards share <code>layoutId</code> inside a <code>LayoutGroup</code>: selecting one hands
          its box to the detail view with a cross-fade, and removing one pops it out of the flow
          while it exits. The list below is a <code>Reorder</code> — drag rows to reorder.
        </p>
      </div>
    </MotionConfig>
  );
}

export const experiment: Experiment = {
  id: "compat-presence-ecosystem",
  group: "compat",
  title: "Presence, layout and reorder together",
  blurb:
    "popLayout exits, an onRest counter, a LayoutGroup-namespaced layoutId hand-off with cross-fade, a Reorder list and MotionConfig isStatic — the ecosystem props working in one tree.",
  tryThis: [
    "Click a card: its box travels to the detail view (shared layoutId + cross-fade)",
    "Remove the first card: it pops out of flow and fades while siblings close the gap",
    "Drag the rows below to reorder them",
    "Toggle isStatic: every animation in the tree becomes instant",
  ],
  uses: [
    "AnimatePresence mode='popLayout' + onRest",
    "LayoutGroup + layoutId cross-fade",
    "Reorder",
    "MotionConfig isStatic",
  ],
  Component: Demo,
};

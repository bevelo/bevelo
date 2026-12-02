import { useState, type JSX } from "react";
import { LayoutGroup, motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Layout flips with scale correction: when a card's box animates to a
// different size, its border-radius and box-shadow are corrected by the
// registered correctors so corners and shadows don't stretch with the box.
// This is the surface addLayoutCorrector feeds — the demo makes the
// correction visible by exaggerating the radius and shadow.

const ITEMS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"] as const;

function Demo(): JSX.Element {
  const [wide, setWide] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div data-example="compat-layout-correctors">
      <div className="row" data-slot="lc-controls">
        <button type="button" onClick={() => setWide((v) => !v)}>
          {wide ? "Tight grid" : "Wide grid"}
        </button>
        <span className="muted">click a card to expand it</span>
      </div>

      <LayoutGroup id="correctors">
        <div
          data-slot="lc-grid"
          style={{
            display: "grid",
            gridTemplateColumns: wide ? "repeat(2, 1fr)" : "repeat(3, 1fr)",
            gap: 14,
            transition: "grid-template-columns 300ms ease",
          }}
        >
          {ITEMS.map((item) => {
            const isOpen = expanded === item;
            return (
              <motion.div
                key={item}
                layout
                layoutId={"lc-" + item}
                data-slot="lc-card"
                onClick={() => setExpanded(isOpen ? null : item)}
                initial={false}
                animate={{
                  height: isOpen ? 180 : 96,
                  borderRadius: isOpen ? 24 : 12,
                  boxShadow: isOpen
                    ? "0 18px 40px -12px rgba(99,102,241,0.55)"
                    : "0 4px 14px -6px rgba(15,23,42,0.6)",
                }}
                transition={{ type: "spring", stiffness: 320, damping: 30 }}
                style={{
                  padding: 16,
                  background: "#1e293b",
                  border: "1px solid #334155",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 600,
                }}
              >
                {item}
              </motion.div>
            );
          })}
        </div>
      </LayoutGroup>

      <p className="muted">
        Toggle the grid or expand a card: the FLIP animates each box to its new size while the
        corrector registry keeps <code>border-radius</code> and <code>box-shadow</code> proportional
        — corners stay round and the shadow doesn't smear mid-flight. <code>layoutId</code> inside
        the <code>LayoutGroup</code> keeps names scoped so a card can travel between layouts.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-layout-correctors",
  group: "compat",
  title: "Layout flips with scale-corrected radius and shadow",
  blurb:
    "layout + layoutId inside a LayoutGroup: cards reflow and expand while the corrector registry keeps border-radius and box-shadow proportional through the FLIP.",
  tryThis: [
    "Toggle Wide/Tight — every card's box animates to its new cell",
    "Click a card — it grows and its radius/shadow correct mid-flight",
    "The shadow never stretches into a smear; corners stay circular",
  ],
  uses: ["layout", "layoutId", "LayoutGroup", "addLayoutCorrector (built-ins)", "spring transition"],
  Component: Demo,
};

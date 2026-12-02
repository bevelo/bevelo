import { useState, type JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Variant propagation and orchestration — the Animation-stagger example from
// the motion repo: a parent names the pose ("open"/"closed"), the children
// adopt the name through context because they carry a variants bag but no
// animate of their own, and the parent's transition prop fans them out with
// staggerChildren/delayChildren.
//
// This simplified demo intentionally omits the reference's when/staggerDirection
// choreography and runs the slide with the items. Both fields are now supported;
// the unmodified official example is registered alongside these experiments.
// The stagger itself sits on the parent's transition prop rather than inside
// the variant bag — that is where this bridge reads orchestration from. Each
// child's curve is a per-property transition map: scale springs, everything
// else tweens, in both directions.

const SIDEBAR = {
  open: { x: 0 },
  closed: { x: -230 },
};

const ITEM = {
  open: { scale: 1, opacity: 1 },
  closed: { scale: 0.5, opacity: 0 },
};

const LABELS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"];

/** Fisher–Yates on a copy: the source shuffles the live array every render. */
function shuffled(list: readonly string[]): string[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = next[i];
    const b = next[j];
    if (a !== undefined && b !== undefined) {
      next[i] = b;
      next[j] = a;
    }
  }
  return next;
}

function Demo(): JSX.Element {
  const [isOpen, setIsOpen] = useState(true);
  const [items, setItems] = useState<string[]>(() => [...LABELS]);

  const toggle = (): void => {
    setIsOpen((open) => !open);
    setItems((current) => shuffled(current));
  };

  return (
    <div data-example="compat-animation-orchestration">
      <div className="row" data-slot="ao-controls">
        <button type="button" data-slot="ao-toggle" onClick={toggle}>
          {isOpen ? "Close sidebar" : "Open sidebar"}
        </button>
        <span className="muted">each toggle re-deals the item order — keys keep identity</span>
      </div>

      <div
        data-slot="ao-stage"
        style={{
          position: "relative",
          height: 300,
          marginTop: 16,
          border: "1px solid #334155",
          borderRadius: 12,
          overflow: "hidden",
        }}
      >
        {/* The content layer the sidebar slides over. */}
        <div
          data-slot="ao-content"
          style={{
            position: "absolute",
            inset: 0,
            padding: 20,
            color: "#64748b",
            fontSize: 13,
            display: "grid",
            placeItems: "center",
          }}
        >
          page content — the sidebar slides over it
        </div>

        <motion.div
          data-slot="ao-sidebar"
          variants={SIDEBAR}
          initial="closed"
          animate={isOpen ? "open" : "closed"}
          transition={{
            type: "tween",
            duration: 0.45,
            ease: "easeInOut",
            staggerChildren: 0.07,
            delayChildren: 0.06,
          }}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 190,
            background: "#0f172a",
            borderRight: "1px solid #334155",
            padding: "18px 14px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {items.map((label) => (
            <motion.div
              key={label}
              data-slot="ao-item"
              variants={ITEM}
              initial="closed"
              transition={{
                default: { type: "tween", duration: 0.3, ease: "easeInOut" },
                scale: { type: "spring", stiffness: 400, damping: 22 },
              }}
              style={{
                height: 38,
                borderRadius: 9,
                background: "#312e81",
                border: "1px solid #4338ca",
                display: "grid",
                placeItems: "center",
                fontSize: 12,
                color: "#c7d2fe",
              }}
            >
              {label}
            </motion.div>
          ))}
        </motion.div>
      </div>

      <p className="muted">
        The sidebar's <code>animate</code> is a variant <em>name</em>, so it propagates: each
        item adopts <code>"open"</code>/<code>"closed"</code> from context because it has a{" "}
        <code>variants</code> bag and no <code>animate</code> of its own. The parent's{" "}
        <code>transition</code> prop carries <code>staggerChildren</code>/<code>delayChildren</code>,
        which the stage's timing channel turns into a per-child start delay — scale springs while
        opacity tweens, through a per-property transition map. This simplified demo closes
        the children with the slide; the official fixture uses afterChildren and staggerDirection.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-animation-orchestration",
  group: "compat",
  title: "Variant propagation with staggered orchestration",
  blurb:
    "A parent's animate=\"name\" reaches children that only declare variants; staggerChildren/delayChildren on the parent's transition prop fan the entrances out.",
  tryThis: [
    "Toggle the sidebar: the panel slides while items cascade in or out",
    "Watch the stagger order survive the shuffle — keys keep each item's identity",
    "Scale springs while opacity tweens: one transition map, two curves",
  ],
  uses: [
    "variant name propagation (InheritedVariant)",
    "staggerChildren / delayChildren via transition prop",
    "per-property transition map (default + scale)",
    "initial as variant label on adopted children",
  ],
  Component: Demo,
};

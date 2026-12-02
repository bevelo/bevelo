import type { JSX } from "react";
import { motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// Gesture targets as variant labels — the Events-* example family (whileHover,
// whileTap, whileFocus, whileInView) written the way a host writes it: each
// while* prop names an entry in the element's OWN variants bag, and the gesture
// snapshot picks the live target per property — drag over tap over hover over
// focus over in-view — with no React render.
//
// Two bridge rules the demo leans on, stated because they are easy to trip:
// a property named only inside a gesture variant has no resting value (scale
// and opacity rest at 1, everything else at 0), so every colour a gesture
// animates also appears in the `rest` variant; and gesture labels resolve
// against the element's own bag — a parent's whileTap does not reach its
// children the way framer-motion's variant propagation does (GAPS.7).

const FRUITS = [
  { name: "Apple", color: "#4ade80" },
  { name: "Banana", color: "#facc15" },
  { name: "Strawberry", color: "#fb7185" },
  { name: "Blueberry", color: "#60a5fa" },
] as const;

const IN_VIEW_ITEMS = ["first", "second", "third", "fourth"] as const;

function Demo(): JSX.Element {
  return (
    <div data-example="compat-gesture-variants">
      {/* whileHover / whileTap / whileFocus as variant labels. Priority is per
          property: press beats hover for scale while hover still owns the
          colour, so a pressed-and-hovered button reads as both at once. */}
      <div className="row" data-slot="gv-fruits">
        {FRUITS.map((fruit) => (
          <motion.button
            key={fruit.name}
            type="button"
            data-slot="gv-fruit"
            initial={false}
            animate="rest"
            whileHover="lift"
            whileTap="press"
            whileFocus="focus"
            variants={{
              rest: { scale: 1, backgroundColor: "#1e293b", color: "#e2e8f0" },
              lift: { scale: 1.1, backgroundColor: fruit.color, color: "#0f172a" },
              press: { scale: 0.92 },
              focus: { scale: 1, backgroundColor: fruit.color, color: "#0f172a" },
            }}
            transition={{ type: "spring", stiffness: 420, damping: 26 }}
            style={{
              padding: "10px 18px",
              borderRadius: 999,
              border: "1px solid #334155",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {fruit.name}
          </motion.button>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 6 }}>
        Hover lifts and colours, press shrinks, keyboard focus (Tab) colours at
        rest scale — tap wins over hover, hover over focus, per property.
      </p>

      {/* whileInView as a variant label, tuned by `viewport`: the cards dim to
          `rest` off-screen and reveal at 60% visibility, live in both
          directions because once is not set. */}
      <div
        data-slot="gv-scroll"
        style={{
          height: 190,
          overflowY: "auto",
          border: "1px solid #334155",
          borderRadius: 12,
          marginTop: 18,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 12 }}>
          {IN_VIEW_ITEMS.map((item, index) => (
            <motion.div
              key={item}
              data-slot="gv-inview"
              initial="hidden"
              animate="rest"
              whileInView="revealed"
              viewport={{ amount: 0.6 }}
              variants={{
                hidden: { opacity: 0, x: -28 },
                rest: { opacity: 0.4, x: 0 },
                revealed: { opacity: 1, x: 0 },
              }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              style={{
                padding: "12px 14px",
                borderRadius: 10,
                background: "#1e293b",
                border: "1px solid #334155",
              }}
            >
              {index + 1}. {item} — 60% into view reveals it
            </motion.div>
          ))}
        </div>
      </div>

      {/* whileDrag as a variant label on an axis-locked drag. The held target
          names only colour/opacity on purpose: the drag owns the element's
          transform, so a transform channel here would be a second writer. */}
      <div
        data-slot="gv-drag-pad"
        style={{
          position: "relative",
          height: 110,
          marginTop: 18,
          border: "1px dashed #334155",
          borderRadius: 12,
        }}
      >
        <motion.div
          data-slot="gv-drag"
          drag="x"
          dragConstraints={{ left: -150, right: 150 }}
          whileDrag="held"
          animate="rest"
          variants={{
            rest: { backgroundColor: "#312e81", opacity: 1 },
            held: { backgroundColor: "#0e7490", opacity: 0.85 },
          }}
          transition={{ type: "spring", stiffness: 380, damping: 28 }}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            marginLeft: -70,
            marginTop: -25,
            width: 140,
            height: 50,
            borderRadius: 12,
            border: "1px solid #4338ca",
            display: "grid",
            placeItems: "center",
            fontWeight: 700,
            cursor: "grab",
          }}
        >
          drag=&quot;x&quot; · whileDrag
        </motion.div>
      </div>

      <p className="muted">
        Every gesture state is a variant label resolved against the element's
        own bag — <code>whileHover=&quot;lift&quot;</code>,{" "}
        <code>whileFocus=&quot;focus&quot;</code>, <code>whileInView=&quot;revealed&quot;</code>,{" "}
        <code>whileDrag=&quot;held&quot;</code>. <code>viewport.amount</code> sets how much of
        the card must show, and <code>drag=&quot;x&quot;</code> locks the drag to one axis.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-gesture-variants",
  group: "compat",
  title: "Gestures as variant labels",
  blurb:
    "whileHover/whileTap/whileFocus/whileInView/whileDrag each name a variant in the element's own bag; the gesture snapshot picks the live target per property, priority drag > tap > hover > focus > in-view.",
  tryThis: [
    "Hover, press and Tab to the fruit buttons — three different variant labels, per-property priority",
    "Scroll the middle box: cards dim at rest and reveal at 60% visibility, both directions",
    "Drag the indigo box sideways: whileDrag holds its colour while drag=\"x\" blocks vertical travel",
  ],
  uses: [
    "whileHover/whileTap/whileFocus variant labels",
    "whileInView + viewport.amount",
    "whileDrag variant label",
    'drag="x"',
    "gesture priority order",
  ],
  Component: Demo,
};

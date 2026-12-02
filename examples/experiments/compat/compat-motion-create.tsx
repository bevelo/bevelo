import { useState, type JSX } from "react";
import { m, motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// motion.create() wraps a host component so it animates through the same
// compat pipeline as motion.div — ref, style and children forward to the
// host's DOM node. m.* is the LazyMotion-era alias for the same proxy.

interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  readonly label: string;
  readonly active?: boolean;
  readonly ref?: React.Ref<HTMLButtonElement>;
  readonly [key: `data-${string}`]: unknown;
}

// A plain host component: no motion knowledge, just a button. motion.create
// is what makes it animatable — it hands `ref` down as a prop (the React 19
// ref-as-prop shape), so the host declares it and attaches it to its node.
function Chip({ label, active = false, style, children, ref, ...rest }: ChipProps) {
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      style={{
        padding: "8px 16px",
        borderRadius: 999,
        border: active ? "2px solid #6366f1" : "1px solid #334155",
        background: active ? "#312e81" : "#1e293b",
        color: "#e2e8f0",
        cursor: "pointer",
        fontWeight: 600,
        ...style,
      }}
    >
      {label}
      {children}
    </button>
  );
}

const MotionChip = motion.create(Chip);

function Demo(): JSX.Element {
  const [active, setActive] = useState(0);
  const chips = ["react", "vue", "svelte", "solid"];

  return (
    <div data-example="compat-motion-create">
      <div className="row" data-slot="mc-chips">
        {chips.map((chip, index) => (
          <MotionChip
            key={chip}
            label={chip}
            active={active === index}
            data-slot="mc-chip"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => setActive(index)}
            animate={{ y: active === index ? -4 : 0 }}
            transition={{ type: "spring", stiffness: 400, damping: 24 }}
          />
        ))}
      </div>

      <div className="row" data-slot="mc-m-alias" style={{ marginTop: 20 }}>
        {/* m.* is the same proxy: identical component identity, same props. */}
        <m.div
          data-slot="mc-m-box"
          initial={{ opacity: 0, rotate: -6 }}
          animate={{ opacity: 1, rotate: 0 }}
          whileHover={{ scale: 1.03 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          style={{
            padding: "14px 20px",
            borderRadius: 12,
            background: "linear-gradient(135deg,#0c4a6e,#1e3a8a)",
            border: "1px solid #38bdf8",
          }}
        >
          m.div — the same proxy under its LazyMotion name
        </m.div>
      </div>

      <p className="muted">
        <code>motion.create(Chip)</code> returns a component that runs the full compat pipeline —
        gestures, animate targets, transitions — while the ref and props land on the host's real
        button. <code>m.*</code> is the same proxy: <code>m.div</code> and <code>motion.div</code>
        share one cached component, so identity and behaviour are identical.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-motion-create",
  group: "compat",
  title: "motion.create() and the m.* alias",
  blurb:
    "A custom button wrapped by motion.create animates through the compat pipeline (gestures, targets, spring); m.* is the same proxy under its LazyMotion name.",
  tryThis: [
    "Hover/tap the chips — whileHover/whileTap work on the wrapped component",
    "Click a chip — it lifts with a spring",
    "The m.div box enters rotated and settles — same proxy, different name",
  ],
  uses: ["motion.create", "m.* alias", "whileHover/whileTap", "spring transition"],
  Component: Demo,
};

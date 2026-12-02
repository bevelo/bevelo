import { useState, type CSSProperties, type JSX } from "react";
import { AnimatePresence, motion } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// AnimatePresence-variants.tsx from the motion repo, on the bridge's new
// `when: "beforeChildren"` orchestration — the one field the earlier
// presence experiments had to leave out.
//
// framer-motion puts the orchestration inside the variant bag
// (listVariants.open.transition = { delayChildren: stagger(1), when:
// "beforeChildren" }). This bridge reads orchestration from the parent's
// `transition` PROP — that is where variant context inherits it — so the
// ul's prop carries duration + when + delayChildren + staggerChildren, and
// the variant bags stay pure targets. The plain 0.7 below is a demo-paced
// stand-in for framer-motion's stagger(1); the stagger() helper now exists too.
//
// This simplified demo predates full afterChildren and variant propagation.
// It deliberately keeps explicit per-item exit/initial labels and a simultaneous
// close. The unmodified official source now lives in official/AnimatePresence-variants.

const LIST_VARIANTS = {
  open: { opacity: 1 },
  closed: { opacity: 0 },
};

const ITEM_VARIANTS = {
  open: { opacity: 1 },
  closed: { opacity: 0 },
};

const ITEMS = ["first", "second", "third"] as const;

const LIST_STYLE: CSSProperties = {
  listStyle: "none",
  margin: "16px 0 0",
  padding: 14,
  borderRadius: 14,
  background: "#1e293b",
  border: "1px solid #334155",
  display: "flex",
  flexDirection: "column",
  gap: 10,
  maxWidth: 340,
};

const ITEM_STYLE: CSSProperties = {
  padding: "12px 14px",
  borderRadius: 10,
  background: "#312e81",
  border: "1px solid #4338ca",
  color: "#e0e7ff",
  fontSize: 14,
};

function Demo(): JSX.Element {
  const [isVisible, setVisible] = useState(true);

  return (
    <div data-example="compat-presence-when">
      <div className="row" data-slot="pw-controls">
        <button
          type="button"
          data-slot="pw-toggle"
          onClick={() => setVisible((v) => !v)}
        >
          {isVisible ? "Remove list" : "Add list"}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {isVisible && (
          <motion.ul
            key="roster"
            data-slot="pw-list"
            initial="closed"
            exit="closed"
            animate="open"
            variants={LIST_VARIANTS}
            transition={{
              duration: 1,
              when: "beforeChildren",
              delayChildren: 0.3,
              staggerChildren: 0.7,
            }}
            style={LIST_STYLE}
          >
            {ITEMS.map((item) => (
              <motion.li
                key={item}
                data-slot="pw-item"
                variants={ITEM_VARIANTS}
                initial="closed"
                exit="closed"
                style={ITEM_STYLE}
              >
                {item}
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      <p className="muted">
        Enter: the <code>ul</code> fades over its own 1s while every child waits it out —{" "}
        <code>when: &quot;beforeChildren&quot;</code> makes each adopted child start only after
        the parent's travel, then <code>delayChildren</code> +{" "}
        <code>index × staggerChildren</code> fan them out. Exit: framer-motion wanted the
        children to lead and the container to follow. This simplified demo keeps the items
        simultaneous instead; the official fixture exercises the full afterChildren sequence.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-presence-when",
  group: "compat",
  title: "beforeChildren orchestration through AnimatePresence",
  blurb:
    "A simplified beforeChildren demo — the parent fades first, adopted children wait out its duration then stagger in; the official fixture covers afterChildren too.",
  tryThis: [
    "Remove the list: the container fades over 1s while the items dissolve inside it",
    "Add it back: the container appears first, then first/second/third fade in one after another — each waits the parent's full second plus its stagger slot",
    "Compare the two directions: enter is sequenced parent-then-children, exit is simultaneous",
  ],
  uses: [
    "when: \"beforeChildren\" on the propagating transition",
    "delayChildren + staggerChildren (plain numbers; stagger() is also exported)",
    "variant adoption through AnimatePresence",
    "explicit and inherited exit variants",
    "AnimatePresence initial={false}",
  ],
  Component: Demo,
};

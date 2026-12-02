import { useEffect, useState, type JSX } from "react";
import { AnimatePresence, motion, usePresence } from "@bevelo/react-compat/motion";
import type { Experiment } from "../types";

// What AnimatePresence keeps mounted, three ways — the AnimatePresence-switch,
// AnimatePresence-parallel-children and usePresence examples from the motion
// repo, together because they are one question: who decides when a removal is
// over?
//
//   switch:          one keyed child; the key swap is the exit+enter pair.
//   parallel:        a fragment is ONE presence key — the machine tracks the
//                    group, and the stage that reports last (the bottom bar's,
//                    mounted last) decides when the whole group may go.
//   usePresence:     the child asks the machine itself — isPresent flips the
//                    moment the key exits, and safeToRemove settles the stage
//                    early, which is how a host ends an exit on its own terms.

const SWAP_PAGES = [
  { key: "day", label: "Day shift", note: "the card that was here exits under the new one", background: "linear-gradient(135deg,#0c4a6e,#164e63)", edge: "#22d3ee" },
  { key: "night", label: "Night shift", note: "popLayout pops the exit out of flow", background: "linear-gradient(135deg,#1e1b4b,#312e81)", edge: "#818cf8" },
] as const;

const BARS = [
  { key: "red", label: "red · 0.9s exit", background: "#7f1d1d", exit: { opacity: 0, x: -36 } },
  { key: "green", label: "green · no exit prop", background: "#14532d", exit: undefined },
  { key: "blue", label: "blue · 1.8s exit — last mounted, so it reports the settle", background: "#1e3a8a", exit: { opacity: 0, x: 36 } },
] as const;

/** The usePresence half: a child that reads its own presence and ends its exit early. */
function Probe(): JSX.Element {
  const [isPresent, safeToRemove] = usePresence();

  useEffect(() => {
    if (isPresent) return undefined;
    // The exit target runs 1.4s; the probe calls it done at 0.5s — safeToRemove
    // force-settles the stage and the machine drops the key on its next beat.
    const timer = setTimeout(safeToRemove, 500);
    return () => clearTimeout(timer);
  }, [isPresent, safeToRemove]);

  return (
    <motion.div
      data-slot="ps-probe"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ type: "tween", duration: 1.4, ease: "easeInOut" }}
      style={{
        padding: "12px 16px",
        borderRadius: 10,
        border: "1px solid #334155",
        background: isPresent ? "#052e16" : "#450a0a",
        color: isPresent ? "#86efac" : "#fca5a5",
        fontWeight: 600,
      }}
    >
      {isPresent ? "present — remove me" : "exiting — safeToRemove fires at 0.5s of a 1.4s exit"}
    </motion.div>
  );
}

function Demo(): JSX.Element {
  const [pageIndex, setPageIndex] = useState(0);
  const [groupVisible, setGroupVisible] = useState(true);
  const [probeVisible, setProbeVisible] = useState(true);
  const [exits, setExits] = useState(0);
  const [rests, setRests] = useState(0);
  const page = SWAP_PAGES[pageIndex] ?? SWAP_PAGES[0];

  return (
    <div data-example="compat-presence-swap">
      {/* A: the switch — one keyed child, popLayout so the exit leaves the flow
          and the enter takes its place immediately. */}
      <div style={{ position: "relative", minHeight: 96 }} data-slot="ps-swap">
        <AnimatePresence mode="popLayout" initial={false} onExitComplete={() => setExits((n) => n + 1)}>
          <motion.div
            key={page.key}
            data-slot="ps-card"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 340, damping: 30 }}
            onClick={() => setPageIndex((i) => (i + 1) % SWAP_PAGES.length)}
            style={{
              padding: "16px 20px",
              borderRadius: 14,
              background: page.background,
              border: "1px solid " + page.edge,
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            {page.label}
            <div style={{ fontSize: 12, fontWeight: 400, opacity: 0.75, marginTop: 4 }}>{page.note}</div>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" onClick={() => setPageIndex((i) => (i + 1) % SWAP_PAGES.length)}>
          Swap the card
        </button>
        <span className="muted" data-slot="ps-exits">onExitComplete ×{exits}</span>
      </div>

      {/* B: parallel children — the fragment is one presence key; the three
          bars inside it exit on their own clocks and the group is removed when
          the last stage reports settled. */}
      <div className="row" style={{ marginTop: 22, alignItems: "stretch" }} data-slot="ps-group">
        <AnimatePresence initial={false} onRest={() => setRests((n) => n + 1)}>
          {groupVisible && (
            <>
              {BARS.map((bar) => (
                <motion.div
                  key={bar.key}
                  data-slot={"ps-bar-" + bar.key}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  {...(bar.exit === undefined ? {} : { exit: bar.exit })}
                  transition={{ type: "tween", duration: bar.key === "red" ? 0.9 : bar.key === "blue" ? 1.8 : 2, ease: "easeInOut" }}
                  style={{
                    flex: 1,
                    minWidth: 120,
                    padding: "14px 12px",
                    borderRadius: 10,
                    background: bar.background,
                    border: "1px solid #334155",
                    fontSize: 12,
                    textAlign: "center",
                  }}
                >
                  {bar.label}
                </motion.div>
              ))}
            </>
          )}
        </AnimatePresence>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" onClick={() => setGroupVisible((v) => !v)}>
          {groupVisible ? "Remove the group" : "Restore the group"}
        </button>
        <span className="muted" data-slot="ps-rests">onRest ×{rests}</span>
      </div>

      {/* C: usePresence — isPresent flips on exit; safeToRemove ends it early. */}
      <div style={{ marginTop: 22, maxWidth: 460 }} data-slot="ps-probe-wrap">
        <AnimatePresence initial={false}>
          {probeVisible && <Probe key="probe" />}
        </AnimatePresence>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" onClick={() => setProbeVisible((v) => !v)}>
          {probeVisible ? "Remove the probe" : "Restore the probe"}
        </button>
        <span className="muted">usePresence: [isPresent, safeToRemove]</span>
      </div>

      <p className="muted">
        The switch swaps one key under <code>mode=&quot;popLayout&quot;</code>: the exit leaves
        the flow and the enter takes its place, <code>onExitComplete</code> counting each
        settle. The group is a fragment — one key to the machine — whose three bars exit on
        different clocks; the last-mounted stage (blue, 1.8s) reports the settle the group
        waits for, and the green bar with no <code>exit</code> holds until then.{" "}
        <code>usePresence</code> reads the same phase inside the child and{" "}
        <code>safeToRemove</code> force-settles the stage at 0.5s of a 1.4s exit.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "compat-presence-swap",
  group: "compat",
  title: "What AnimatePresence keeps mounted",
  blurb:
    "A keyed single-child swap under popLayout, a fragment of three bars exiting in parallel as one presence key, and usePresence's [isPresent, safeToRemove] ending an exit early — the AnimatePresence-switch / parallel-children / usePresence examples together.",
  tryThis: [
    "Swap the card: the old one pops out of flow and fades under the new one",
    "Remove the group: red fades first, green holds with no exit, blue reports last — onRest fires once",
    "Remove the probe: it turns red mid-exit and vanishes at 0.5s of a 1.4s exit",
  ],
  uses: [
    "AnimatePresence mode='popLayout' + onExitComplete/onRest",
    "initial={false}",
    "keyed single-child swap",
    "fragment as one presence key",
    "usePresence safeToRemove",
  ],
  Component: Demo,
};

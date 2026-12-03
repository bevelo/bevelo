// Core's disclosure phase machine and @bevelo/motion's presenceStep describe the same
// lifecycle under different names. Core cannot import the engine, so this test pins the
// two together: every event sequence must produce the same state sequence under the
// mapping opening/open/closing/closed <-> entering/open/exiting/closed.

import { describe, expect, it } from "vite-plus/test";
import { presenceStep } from "@bevelo/motion/presence";
import type { PresenceEvent, PresenceState } from "@bevelo/motion/presence";
import { phaseAfter } from "../src/foundation/disclosure/presence";
import type { DisclosurePhase, DisclosurePhaseEvent } from "../src/foundation/disclosure/presence";

const STATE_OF: Record<DisclosurePhase, PresenceState> = {
  closed: "closed",
  opening: "entering",
  open: "open",
  closing: "exiting",
};

const EVENT_OF: Record<DisclosurePhaseEvent["kind"], PresenceEvent> = {
  open: { type: "show" },
  close: { type: "hide" },
  "enter-end": { type: "settled", phase: "entering" },
  "exit-end": { type: "settled", phase: "exiting" },
};

const PHASES: readonly DisclosurePhase[] = ["closed", "opening", "open", "closing"];
const KINDS: readonly DisclosurePhaseEvent["kind"][] = ["open", "close", "enter-end", "exit-end"];

/** With no animation the live layer settles a phase as soon as it starts. */
function settleAtOnce(state: PresenceState): PresenceState {
  return state === "entering" || state === "exiting"
    ? presenceStep(state, { type: "settled", phase: state })
    : state;
}

/** Both machines' state sequences for the same events, in motion's names. */
function run(
  start: DisclosurePhase,
  kinds: readonly DisclosurePhaseEvent["kind"][],
  animate: boolean,
): { core: PresenceState[]; motion: PresenceState[] } {
  let phase = start;
  let state = STATE_OF[start];
  const core: PresenceState[] = [];
  const motion: PresenceState[] = [];
  for (const kind of kinds) {
    phase = phaseAfter(phase, { kind }, { animate });
    state = presenceStep(state, EVENT_OF[kind]);
    if (!animate) state = settleAtOnce(state);
    core.push(STATE_OF[phase]);
    motion.push(state);
  }
  return { core, motion };
}

describe("disclosure phase machine conforms to presenceStep", () => {
  for (const phase of PHASES) {
    for (const kind of KINDS) {
      it(phase + " + " + kind, () => {
        const { core, motion } = run(phase, [kind], true);
        expect(core).toEqual(motion);
      });
    }
  }

  const sequences: Record<string, readonly DisclosurePhaseEvent["kind"][]> = {
    open: ["open", "enter-end"],
    close: ["open", "enter-end", "close", "exit-end"],
    "reopen during exit": ["open", "enter-end", "close", "open", "enter-end"],
    "close during entry": ["open", "close", "exit-end"],
    "late exit settle after reopen": ["open", "enter-end", "close", "open", "exit-end", "enter-end"],
    "late enter settle after close": ["open", "close", "enter-end", "exit-end"],
    "repeated wishes": ["open", "open", "enter-end", "close", "close", "exit-end"],
  };

  for (const [name, kinds] of Object.entries(sequences)) {
    it(name, () => {
      const { core, motion } = run("closed", kinds, true);
      expect(core).toEqual(motion);
    });

    it(name + " under reduced motion", () => {
      const { core, motion } = run("closed", kinds, false);
      expect(core).toEqual(motion);
    });
  }
});

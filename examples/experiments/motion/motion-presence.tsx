import { useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import { createPresenceList, createStage } from "@ui-kit/motion";
import type { Policy, PresenceEntry, PresenceEntryPhase, PresenceList, Stage } from "@ui-kit/motion";
import type { Experiment } from "../types";

// Presence over a keyed list: the chips the host wants are the host's state, and the
// machine answers one question the host cannot — "may I unmount this key yet?" — by
// asking the key's stage whether it has settled. Nothing here uses a timeout, because a
// timeout would cut a slow exit short and stretch a fast one.

interface ChipDefinition {
  readonly id: string;
  readonly label: string;
}

const CHIPS: readonly ChipDefinition[] = [
  { id: "mint", label: "Mint" },
  { id: "amber", label: "Amber" },
  { id: "sky", label: "Sky" },
  { id: "rose", label: "Rose" },
  { id: "lime", label: "Lime" },
  { id: "violet", label: "Violet" },
  { id: "sand", label: "Sand" },
  { id: "coral", label: "Coral" },
];

/** The whole motion of a chip is three tracks on its own stage. */
const SPRING: Policy = { type: "spring", stiffness: 420, damping: 30 };
const FADE: Policy = { type: "tween", durationMs: 220, ease: "easeOut" };

/**
 * One chip: an element, a stage on the shared loop, and the machine it reports its
 * settle to. The chip owns its own lifetime because keyed children mount and unmount on
 * their own schedule; the host only says which keys it wants.
 */
function Chip(props: {
  readonly id: string;
  readonly label: string;
  readonly phase: PresenceEntryPhase;
  readonly loop: FrameLoop;
  readonly presence: PresenceList<string>;
  readonly onRemove: (id: string) => void;
  readonly onRevive: (id: string) => void;
}): JSX.Element {
  const { id, label, phase, loop, presence, onRemove, onRevive } = props;
  const elementRef = useRef<HTMLButtonElement | null>(null);
  const stageRef = useRef<Stage | null>(null);
  // The intent is a function of host state, so the state it reads has to survive a
  // render without re-registering the track. Two refs, updated by effects, are that seam.
  const phaseRef = useRef(phase);
  const enteredRef = useRef(false);
  /**
   * Mounting is not an animation: a stage starts a track at the intent it was born with.
   * An entrance is therefore a *second* intent — the chip is born hidden, and the frame
   * after mount it is shown. Rejected alternative: a CSS keyframe, which would be a
   * second animation system beside the one the reader is here to see.
   */
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    phaseRef.current = phase;
    stageRef.current?.request();
  }, [phase]);

  useEffect(() => {
    enteredRef.current = entered;
    stageRef.current?.request();
  }, [entered]);

  useEffect(() => {
    const element = elementRef.current;
    if (element === null) return;
    const stage = createStage(element, { frame: loop, name: "chip:" + id });
    const hidden = (): boolean => phaseRef.current === "exiting" || !enteredRef.current;
    stage.track({
      name: "opacity",
      role: "opacity",
      policy: FADE,
      intent: () => (hidden() ? 0 : 1),
    });
    stage.track({
      name: "y",
      role: "transform",
      policy: SPRING,
      intent: () => (hidden() ? 14 : 0),
    });
    stage.track({
      name: "scale",
      role: "scale",
      policy: SPRING,
      intent: () => (hidden() ? 0.82 : 1),
    });
    stageRef.current = stage;
    // Attach before the first frame: the machine asks this stage whether the exit is over.
    presence.attach(id, stage);
    const cancel = loop.scheduler.request(() => setEntered(true));
    return () => {
      loop.scheduler.cancel(cancel);
      stageRef.current = null;
      stage.dispose();
    };
  }, [id, loop, presence]);

  return (
    <button
      ref={elementRef}
      type="button"
      data-slot="m-chip"
      data-phase={phase}
      onClick={() => (phase === "exiting" ? onRevive(id) : onRemove(id))}
    >
      <span data-slot="m-chip-dot" aria-hidden="true" />
      {label}
    </button>
  );
}

function Demo(): JSX.Element {
  const [keys, setKeys] = useState<readonly string[]>(() => CHIPS.map((chip) => chip.id));
  const [entries, setEntries] = useState<readonly PresenceEntry<string>[]>([]);
  const [engine, setEngine] = useState<{ readonly loop: FrameLoop; readonly presence: PresenceList<string> } | null>(
    null,
  );
  const [note, setNote] = useState("Click a chip to send it out.");

  useEffect(() => {
    const loop = createFrameLoop();
    const presence = createPresenceList<string>({ frame: loop, name: "chips" });
    // The unmount trigger, and the only thing that removes a key: the machine fires this
    // after the leaving stage has settled, never on a timer.
    const stop = presence.onSettled((key) => {
      setKeys((current) => current.filter((entry) => entry !== key));
    });
    setEngine({ loop, presence });
    return () => {
      stop();
      presence.dispose();
      loop.dispose();
    };
  }, []);

  // The machine is not a store, so the host mirrors its order into state once per sync:
  // that copy is what makes a just-removed chip render with phase "exiting" instead of
  // disappearing before it can move.
  useEffect(() => {
    if (engine === null) return;
    engine.presence.sync(keys);
    setEntries(engine.presence.entries.slice());
  }, [engine, keys]);

  const labelOf = (id: string): string => CHIPS.find((chip) => chip.id === id)?.label ?? id;

  const remove = (id: string): void => {
    setKeys((current) => current.filter((key) => key !== id));
    setNote('Removing "' + labelOf(id) + '": click it again before it lands and the same stage reverses.');
  };

  const revive = (id: string): void => {
    setKeys((current) => (current.includes(id) ? current : [...current, id]));
    setNote('"' + labelOf(id) + '" came back mid-exit: the machine revives the entry, it does not remount it.');
  };

  const missing = CHIPS.filter((chip) => !keys.includes(chip.id));
  const add = (): void => {
    const next = missing[0];
    if (next === undefined) return;
    setKeys((current) => [...current, next.id]);
    setNote('Added "' + next.label + '" back: a new key enters, it does not replay an exit.');
  };

  const reset = (): void => {
    setKeys(CHIPS.map((chip) => chip.id));
    setNote("Every key the host wants is listed again; keys already leaving are revived.");
  };

  const shown = entries.filter((entry) => entry.phase !== "exiting").length;
  const leaving = entries.length - shown;

  return (
    <div data-example="motion-presence">
      <div data-slot="m-toolbar">
        <button type="button" data-slot="m-action" onClick={add} disabled={missing.length === 0}>
          Add chip
        </button>
        <button type="button" data-slot="m-action" onClick={reset}>
          Reset
        </button>
        <output data-slot="m-counter">
          {shown} present · {leaving} leaving
        </output>
      </div>
      {engine === null ? null : (
        <ul data-slot="m-chips">
          {entries.map((entry) => (
            <li key={entry.key} data-slot="m-cell">
              <Chip
                id={entry.key}
                label={labelOf(entry.key)}
                phase={entry.phase}
                loop={engine.loop}
                presence={engine.presence}
                onRemove={remove}
                onRevive={revive}
              />
            </li>
          ))}
        </ul>
      )}
      <p data-slot="m-note" aria-live="polite">
        {note}
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-presence",
  group: "motion",
  title: "Enter and exit",
  blurb: "A chip leaves only when its own stage has settled, and comes back if you click it mid-flight.",
  tryThis: [
    "Click a chip, then click the fading chip to bring it back",
    "Remove three quickly and watch each exit finish on its own",
    "Reset while things are leaving",
  ],
  uses: ["createPresenceList", "createStage"],
  Component: Demo,
};

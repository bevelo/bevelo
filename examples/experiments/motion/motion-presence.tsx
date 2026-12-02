import { useEffect, useState, useSyncExternalStore, type JSX } from "react";
import { createPresenceGroup, springRunner } from "@bevelo/motion";
import type { PresenceGroup } from "@bevelo/motion";
import type { Experiment } from "../types";

// Presence over a keyed list: the chips the host wants are the host's state, and the
// group answers the question the host cannot, "may I unmount this key yet?", by waiting
// for the key's exit run to settle. A spring plays both phases, so a chip clicked again
// mid-exit reverses from where it is, at the speed it had.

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

const runner = springRunner({
  spring: { stiffness: 420, damping: 30 },
  write(el, progress) {
    const style = (el as HTMLElement).style;
    style.opacity = String(Math.min(1, Math.max(0, progress)));
    style.transform = `translateY(${(1 - progress) * 14}px) scale(${0.82 + 0.18 * progress})`;
  },
});

const labelOf = (id: string): string => CHIPS.find((chip) => chip.id === id)?.label ?? id;

function Demo(): JSX.Element {
  const [keys, setKeys] = useState<readonly string[]>(() => CHIPS.map((chip) => chip.id));
  const [group] = useState<PresenceGroup<string>>(() => createPresenceGroup<string>({ runner, initial: false }));
  const entries = useSyncExternalStore(group.subscribe, group.get, group.get);
  // One ref callback per key, so a re-render does not detach and re-attach a chip mid-run.
  const [refs] = useState(() => new Map<string, (el: HTMLLIElement | null) => void>());
  const refFor = (key: string): ((el: HTMLLIElement | null) => void) => {
    let ref = refs.get(key);
    if (ref === undefined) {
      let detach: (() => void) | null = null;
      ref = (el) => {
        detach?.();
        detach = el === null ? null : group.attach(key, el);
      };
      refs.set(key, ref);
    }
    return ref;
  };
  const [note, setNote] = useState("Click a chip to send it out.");

  useEffect(() => () => group.dispose(), [group]);
  useEffect(() => {
    group.sync(keys, (key) => key);
  }, [group, keys]);

  const remove = (id: string): void => {
    setKeys((current) => current.filter((key) => key !== id));
    setNote('Removing "' + labelOf(id) + '": click it again before it lands and the same spring reverses.');
  };

  const revive = (id: string): void => {
    setKeys((current) => (current.includes(id) ? current : [...current, id]));
    setNote('"' + labelOf(id) + '" came back mid-exit: the entry reverses, it does not remount.');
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
    setNote("Every key the host wants is listed again; keys already leaving reverse.");
  };

  const leaving = entries.filter((entry) => entry.state === "exiting").length;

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
          {entries.length - leaving} present · {leaving} leaving
        </output>
      </div>
      <ul data-slot="m-chips">
        {entries.map((entry) => (
          <li key={entry.key} data-slot="m-cell" ref={refFor(entry.key)}>
            <button
              type="button"
              data-slot="m-chip"
              data-phase={entry.state}
              onClick={() => (entry.state === "exiting" ? revive(entry.key) : remove(entry.key))}
            >
              <span data-slot="m-chip-dot" aria-hidden="true" />
              {labelOf(entry.value)}
            </button>
          </li>
        ))}
      </ul>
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
  blurb: "A chip unmounts only when its exit spring has settled, and comes back if you click it mid-flight.",
  tryThis: [
    "Click a chip, then click the fading chip to bring it back",
    "Remove three quickly and watch each exit finish on its own",
    "Reset while things are leaving",
  ],
  uses: ["createPresenceGroup", "springRunner"],
  Component: Demo,
};

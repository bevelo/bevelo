import { useState } from "react";
import { createRoot } from "react-dom/client";
import { usePresence, usePresenceGroup } from "@bevelo/react/presence";
import { GROUP, groupMode, SWAPPED } from "../shared";

const MODE = { mode: groupMode() };
const keyOf = (value: string): string => value;

function Panel() {
  const [open, setOpen] = useState(false);
  const presence = usePresence(open);
  return (
    <section>
      <button type="button" data-action="toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        Toggle
      </button>
      {presence.mounted ? (
        <div ref={presence.ref} data-panel="" className="e2e-panel">
          Panel
        </div>
      ) : null}
    </section>
  );
}

function Group() {
  const [values, setValues] = useState<readonly string[]>(GROUP);
  const entries = usePresenceGroup(values, keyOf, MODE);
  return (
    <section>
      <button type="button" data-action="swap" onClick={() => setValues(SWAPPED)}>Swap b for d</button>
      <button type="button" data-action="reset" onClick={() => setValues(GROUP)}>Reset</button>
      <ul data-group="" className="e2e-group">
        {entries.map((entry) => (
          <li key={entry.key} ref={entry.ref} data-key={entry.key} className="e2e-member">
            {entry.value}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(
    <>
      <Panel />
      <Group />
    </>,
  );
}

// The Solid port of components/collapsible/react/controlled.tsx (collapsible-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Collapsible } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const body: Child[] = ["Region, retry policy and timeout overrides."];

/** Controlled: a host button toggles the same panel from outside. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <Collapsible
        label="Advanced settings"
        open={open()}
        children={body}
        onOpenChange={setOpen}
      />
      <p class="muted" data-log>open: {String(open())}</p>
      <button type="button" onClick={() => setOpen((current) => !current)}>
        Toggle from the host
      </button>
    </div>
  );
}

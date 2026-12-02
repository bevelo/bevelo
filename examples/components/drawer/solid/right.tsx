// The Solid port of components/drawer/react/right.tsx (drawer-right): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Drawer } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

/** Controlled: the host owns open, and the body's own button asks to close. */
export function Example() {
  const [open, setOpen] = createSignal(false);
  const [log, setLog] = createSignal("nothing has happened yet");
  const body: Child[] = [
    {
      tag: "p",
      children: ["The width comes from size, so this panel is 320px wide on any screen."],
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: { click: () => setOpen(false) },
      children: ["Close drawer"],
    },
  ];
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>Open right drawer</button>
      </div>
      <Drawer
        open={open()}
        side="right"
        size={320}
        label="Filters"
        description="Narrow the list without leaving it."
        children={body}
        onOpenChange={(next, reason) => {
          setOpen(next);
          setLog("onOpenChange(" + next + ", " + reason + ")");
        }}
      />
      <p class="muted" data-log>{log()}</p>
    </div>
  );
}

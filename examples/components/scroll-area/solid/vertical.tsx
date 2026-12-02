// The Solid port of components/scroll-area/react/vertical.tsx (scroll-area-vertical): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { ScrollArea } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const rows: Child[] = Array.from({ length: 24 }, (_, index) => ({
  tag: "p",
  children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
}));

/** The viewport scrolls; the host owns the box it is given and hears every position. */
export function Example() {
  const [log, setLog] = createSignal("no scroll yet");
  return (
    <div class="stack">
      <div style={{ height: "180px", width: "260px" }}>
        <ScrollArea
          label="Activity log"
          children={rows}
          onScroll={(position) => setLog("scrolled to " + Math.round(position.y) + "px")}
        />
      </div>
      <p data-log>{log()}</p>
    </div>
  );
}

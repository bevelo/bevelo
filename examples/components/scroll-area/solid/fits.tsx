// The Solid port of components/scroll-area/react/fits.tsx (scroll-area-fits): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { ScrollArea } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const rows: Child[] = Array.from({ length: 2 }, (_, index) => ({
  tag: "p",
  children: ["Row " + String(index + 1) + " — enough text to overflow the viewport."],
}));

export function Example() {
  const [log, setLog] = createSignal("at rest");
  return (
    <div class="stack">
      <div style={{ height: "140px", width: "260px" }}>
        <ScrollArea
          label="Short content"
          children={rows}
          onScroll={(position) => setLog("x " + position.x + ", y " + position.y)}
        />
      </div>
      <p data-log>{log()}</p>
    </div>
  );
}

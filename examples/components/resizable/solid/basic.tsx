// The Solid port of components/resizable/react/basic.tsx (resizable-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Resizable } from "@bevelo/solid";
import type { Child, ResizablePanel } from "@bevelo/core";

const panels: readonly ResizablePanel[] = [
  { id: "sidebar", defaultSize: 30, min: 15 },
  { id: "main", defaultSize: 70 },
];
const labels: Child[] = ["Sidebar", "Editor"];

/** The separator reports the sizes after a gesture; the host owns nothing to apply. */
export function Example() {
  const [log, setLog] = createSignal("no gesture yet");
  return (
    <div>
      <Resizable
        label="Editor layout"
        panels={panels}
        children={labels}
        onResize={(sizes) => setLog(sizes.map((size) => size + "%").join(" / "))}
      />
      <p data-log>{log()}</p>
    </div>
  );
}

// The Solid port of components/button-group/react/vertical.tsx (button-group-vertical): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button } from "@bevelo/solid";

/** orientation="vertical" is announced on the group and lays the column out. */
export function Example() {
  const [log, setLog] = createSignal("zoom unchanged");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Zoom" aria-orientation="vertical" data-attached="">
          <Button label="Zoom in" onClick={() => setLog("zoomed in")} />
          <Button label="Zoom out" onClick={() => setLog("zoomed out")} />
          <Button label="Reset zoom" onClick={() => setLog("zoom reset")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}

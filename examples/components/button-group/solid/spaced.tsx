// The Solid port of components/button-group/react/spaced.tsx (button-group-spaced): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button } from "@bevelo/solid";

/** No data-attached: the buttons keep one name but draw their own edges. */
export function Example() {
  const [log, setLog] = createSignal("no page change yet");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Page actions" aria-orientation="horizontal">
          <Button label="Previous" onClick={() => setLog("previous page")} />
          <Button label="Next" onClick={() => setLog("next page")} />
          <Button label="Last" onClick={() => setLog("last page")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}

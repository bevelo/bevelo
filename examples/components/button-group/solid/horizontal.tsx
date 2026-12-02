// The Solid port of components/button-group/react/horizontal.tsx (button-group-horizontal): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button } from "@bevelo/solid";

/** The group is its markup; each button is the adapter's Button and reports its own press. */
export function Example() {
  const [log, setLog] = createSignal("nothing pressed yet");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Document actions" aria-orientation="horizontal" data-attached="">
          <Button label="Save draft" onClick={() => setLog("saved a draft")} />
          <Button label="Preview" onClick={() => setLog("previewed")} />
          <Button label="Publish" onClick={() => setLog("published")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}

// The Solid port of components/button/react/basic.tsx (button-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button } from "@bevelo/solid";

/** The React variant log line, driven by the press details instead of a ref. */
export function Example() {
  const [log, setLog] = createSignal("nothing pressed yet");
  return (
    <div class="stack">
      <div class="row">
        <Button label="Save" onClick={(_event, details) => setLog("pressed via " + details.source)} />
      </div>
      <p data-log>{log()}</p>
    </div>
  );
}

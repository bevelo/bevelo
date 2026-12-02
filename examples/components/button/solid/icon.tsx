// The Solid port of components/button/react/icon.tsx (button-icon): the same
// props and visible behaviour, using @bevelo/solid.
import { icon } from "@bevelo/icons";
import { createSignal } from "solid-js";
import { Button } from "@bevelo/solid";

/** children mixes icon descriptions and text; the text still names the button. */
export function Example() {
  const [log, setLog] = createSignal("idle");
  return (
    <div class="row">
      <Button onClick={() => setLog("downloaded")} children={[icon("download"), " Download"]} />
      <Button onClick={() => setLog("opened")} children={["Open ", icon("external-link")]} />
      <p data-log>last: {log()}</p>
    </div>
  );
}

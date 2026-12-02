// The Solid port of components/button-group/react/formatting.tsx (button-group-formatting): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

const bold: Child[] = [
  { tag: "span", attrs: { "aria-hidden": "true" }, children: ["B"] },
  " Bold",
];
const italic: Child[] = [
  { tag: "span", attrs: { "aria-hidden": "true" }, children: ["I"] },
  " Italic",
];
const underline: Child[] = [
  { tag: "span", attrs: { "aria-hidden": "true" }, children: ["U"] },
  " Underline",
];

/** Formatting bar: aria-hidden icons, labels still name each button. */
export function Example() {
  const [log, setLog] = createSignal("no command chosen yet");
  return (
    <div class="stack">
      <div class="row">
        <div role="group" aria-label="Text formatting" aria-orientation="horizontal" data-attached="">
          <Button label="Bold" children={bold} onClick={() => setLog("bold")} />
          <Button label="Italic" children={italic} onClick={() => setLog("italic")} />
          <Button label="Underline" children={underline} onClick={() => setLog("underline")} />
        </div>
      </div>
      <p data-log class="muted">{log()}</p>
    </div>
  );
}

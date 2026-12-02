// The Solid port of components/color-picker/react/basic.tsx (color-picker-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { ColorPicker } from "@bevelo/solid";

/** Uncontrolled: the picker keeps its value and reports each accepted change. */
export function Example() {
  const [color, setColor] = createSignal("#3b82f6");
  return (
    <div class="stack">
      <ColorPicker label="Accent colour" defaultValue="#3b82f6" onChange={setColor} />
      <p class="muted" data-log>reported: {color()}</p>
    </div>
  );
}

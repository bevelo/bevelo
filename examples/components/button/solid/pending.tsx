// The Solid port of components/button/react/pending.tsx (button-pending): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Button } from "@bevelo/solid";

/** The promise keeps the button busy; every press meanwhile is ignored. */
export function Example() {
  const [saved, setSaved] = createSignal(0);
  const save = async () => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    setSaved((count) => count + 1);
  };
  return (
    <div class="stack">
      <div class="row">
        <Button label="Save" onClick={save} />
      </div>
      <p data-log>{saved() === 0 ? "nothing saved yet" : "saved " + saved() + " times"}</p>
    </div>
  );
}

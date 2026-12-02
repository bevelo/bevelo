// The Solid port of components/checkbox/react/custom-mark.tsx (checkbox-custom-mark): the same
// props and visible behaviour, using @bevelo/solid.
import { icon } from "@bevelo/icons";
import { createSignal } from "solid-js";
import { Checkbox } from "@bevelo/solid";

/** indicator replaces the tick; the star is aria-hidden decoration. */
export function Example() {
  const [watched, setWatched] = createSignal(false);
  const mark = [icon("star")];
  return (
    <div class="stack">
      <Checkbox
        label="Watch this repository"
        indicator={mark}
        checked={watched()}
        onChange={setWatched}
      />
      <Checkbox label="Watch releases" indicator={mark} defaultChecked />
      <p class="muted" data-log>watching: {String(watched())}</p>
      <p class="muted">
        A screen reader reads the label and the checked state, never the star: the mark is
        decoration, and the label is the checkbox's name.
      </p>
    </div>
  );
}

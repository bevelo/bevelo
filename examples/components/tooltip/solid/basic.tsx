// The Solid port of components/tooltip/react/basic.tsx (tooltip-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Tooltip } from "@bevelo/solid";

/** Controlled: the trigger events move open, the panel reports the rest. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button
          ref={trigger}
          type="button"
          aria-describedby="tooltip-save"
          onPointerEnter={() => setOpen(true)}
          onPointerLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          Save
        </button>
      </div>
      <Tooltip
        id="tooltip-save"
        label="Saves your changes to this document"
        open={open()}
        anchor={() => trigger}
        onOpenChange={(next) => setOpen(next)}
      />
      <p class="muted">Hover or focus Save, then press Escape while it is open.</p>
    </div>
  );
}

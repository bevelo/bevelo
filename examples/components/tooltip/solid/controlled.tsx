// The Solid port of components/tooltip/react/controlled.tsx (tooltip-controlled): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Tooltip } from "@bevelo/solid";

/** Controlled: the host owns open and can flip it without a pointer. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="row">
      <button
        ref={trigger}
        type="button"
        aria-describedby="tooltip-controlled"
        onPointerEnter={() => setOpen(true)}
        onPointerLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        Autosave
      </button>
      <Tooltip
        id="tooltip-controlled"
        label="Autosave keeps a copy every 30 seconds"
        open={open()}
        anchor={() => trigger}
        onOpenChange={setOpen}
      />
      <div class="row">
        <button type="button" onClick={() => setOpen(true)}>
          Open from the host
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          Close from the host
        </button>
        <p class="muted" data-log>open: {String(open())}</p>
      </div>
    </div>
  );
}

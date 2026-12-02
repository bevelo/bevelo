// The Solid port of components/tooltip/react/instant.tsx (tooltip-instant): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Tooltip } from "@bevelo/solid";

/** delayDuration=0, closeDelay=0: the panel follows the pointer instantly. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  return (
    <div class="row">
      <button
        ref={trigger}
        type="button"
        onPointerEnter={() => setOpen(true)}
        onPointerLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        Formatting help
      </button>
      <Tooltip
        label="F2 opens the formatting panel"
        placement="right"
        delayDuration={0}
        closeDelay={0}
        open={open()}
        anchor={() => trigger}
        onOpenChange={setOpen}
      />
    </div>
  );
}

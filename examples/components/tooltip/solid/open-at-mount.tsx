// The Solid port of components/tooltip/react/open-at-mount.tsx (tooltip-open-at-mount): the same
// props and visible behaviour, using @bevelo/solid.
import { Tooltip } from "@bevelo/solid";

/** defaultOpen: open with no gesture; Escape still closes it. */
export function Example() {
  let anchor!: HTMLButtonElement;
  return (
    <div class="row">
      <button ref={anchor} type="button">
        Export
      </button>
      <Tooltip
        label="Writes a PDF next to the original file"
        placement="bottom"
        defaultOpen
        anchor={() => anchor}
      />
    </div>
  );
}

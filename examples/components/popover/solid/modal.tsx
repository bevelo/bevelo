// The Solid port of components/popover/react/modal.tsx (popover-modal): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Popover } from "@bevelo/solid";
import type { Child } from "@bevelo/core";

/** modal: focus moves in, Tab is trapped, the page behind goes inert. */
export function Example() {
  let trigger!: HTMLButtonElement;
  const [open, setOpen] = createSignal(false);
  const body: Child[] = [
    { tag: "p", children: ["One field, one button, and the page behind cannot be reached."] },
    {
      tag: "input",
      attrs: { type: "text", "aria-label": "Project name", placeholder: "Quarterly plan" },
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: {
        click: () => setOpen(false),
      },
      children: ["Save and close"],
    },
  ];
  return (
    <div class="stack">
      <div class="row">
        <button ref={trigger} type="button" onClick={() => setOpen(true)}>
          Rename project
        </button>
      </div>
      <Popover
        open={open()}
        modal
        label="Rename project"
        anchor={() => trigger}
        children={body}
        onOpenChange={setOpen}
      />
    </div>
  );
}

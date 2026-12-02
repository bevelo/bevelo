<!--
  The Svelte port of components/popover/react/modal.tsx (popover-modal): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Popover } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let open = $state(false);
  let trigger: HTMLButtonElement | undefined;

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
        click: () => {
          open = false;
        },
      },
      children: ["Save and close"],
    },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function changed(next: boolean): void {
    open = next;
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={() => (open = true)}>Rename project</button>
  </div>
  <Popover
    {open}
    modal
    label="Rename project"
    {anchor}
    children={body}
    onOpenChange={changed}
  />
</div>

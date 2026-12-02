<!--
  A disabled popover in @bevelo/svelte: the trigger asks to open and the panel
  refuses, while the trigger's own handler still runs.
-->
<script lang="ts">
  import { Popover } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let open = $state(false);
  let log = $state("no request yet");
  let trigger: HTMLButtonElement | undefined;

  const body: Child[] = [
    { tag: "p", children: ["This text is never shown while the panel is disabled."] },
  ];

  function anchor(): Element | undefined {
    return trigger;
  }

  function requested(): void {
    open = true;
    log = "the trigger asked to open";
  }
</script>

<div class="stack">
  <div class="row">
    <button bind:this={trigger} type="button" onclick={requested}>Open a disabled panel</button>
  </div>
  <Popover {open} disabled label="Unavailable" {anchor} children={body} />
  <p data-log>{log}</p>
</div>

<script lang="ts">
  import type { Component } from "svelte";
  import type { OverlaySnippetProps } from "../src/index";

  let { overlay: Overlay, value, ...rest }: { overlay: Component<any>; value?: unknown; [key: string]: unknown } = $props();
</script>

<Overlay {...rest}>
  {#snippet children(scope: OverlaySnippetProps)}
    <div><p class="who">{String(scope.payload ?? "")}</p><button class="done" onclick={() => scope.close(value)}>Done</button></div>
  {/snippet}
</Overlay>

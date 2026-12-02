<!--
  The Svelte port of components/token-input/react/basic.tsx (token-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { TokenInput } from "@bevelo/svelte";
  import type { Token } from "@bevelo/core";

  let tokens = $state<Token[]>([
    { id: "design", label: "design" },
    { id: "api", label: "api" },
  ]);
  const summary = $derived(
    tokens.length + " tokens: " + tokens.map((token) => token.label).join(", "),
  );

  function changed(next: readonly Token[]): void {
    tokens = [...next];
  }
</script>

<div class="stack">
  <TokenInput
    label="Labels"
    placeholder="Type a label and press Enter"
    {tokens}
    onChange={changed}
  />
  <p class="muted" data-log>{summary}</p>
</div>

<script lang="ts">
  import TokenInput from "../src/token-input.svelte";
  import TokenInputEditor from "../src/token-input-editor.svelte";
  import TokenInputToken from "../src/token-input-token.svelte";
  import TokenInputTokenRemove from "../src/token-input-token-remove.svelte";
  import type { TokenSegments } from "@bevelo/core";

  let {
    value = $bindable(),
    custom = false,
    ...rest
  }: { value?: TokenSegments | undefined; custom?: boolean; [key: string]: unknown } = $props();
  let field: TokenInput | undefined = $state();

  export function api() {
    return field?.api() as unknown as Record<string, (...args: never[]) => unknown>;
  }
</script>

{#if custom}
  <TokenInput bind:this={field} bind:value label="Prompt" {...rest}>
    {#snippet token(entry)}
      <TokenInputToken>#{entry.label}<TokenInputTokenRemove /></TokenInputToken>
    {/snippet}
    <TokenInputEditor />
  </TokenInput>
{:else}
  <TokenInput bind:this={field} bind:value label="Prompt" {...rest}>
    <TokenInputEditor />
  </TokenInput>
{/if}

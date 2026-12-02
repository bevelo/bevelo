<!--
  Mixed text and tokens with @bevelo/svelte: children switch TokenInput to
  segments. Attach inserts a file token at the caret, Backspace at the start of
  the editor removes the token before it, Enter sends.
-->
<script lang="ts">
  import { TokenInput, TokenInputEditor, TokenInputToken, TokenInputTokenRemove, toText } from "@bevelo/svelte";
  import type { TokenInputValue } from "@bevelo/svelte";

  let value = $state<TokenInputValue>(["Explain ", { type: "file", value: "src/routes.ts", label: "routes.ts" }]);
  let prompt: TokenInput | undefined = $state();
  let log = $state("");

  function attach(): void {
    (prompt?.api() as { insert(token: unknown): void } | undefined)?.insert({ type: "file", value: "README.md", label: "README.md" });
  }
</script>

<div class="stack">
  <TokenInput bind:this={prompt} bind:value label="Prompt" onSubmit={(next) => (log = "Sent " + toText(next as TokenInputValue))}>
    {#snippet token(entry)}
      <TokenInputToken>{entry.label}<TokenInputTokenRemove /></TokenInputToken>
    {/snippet}
    <TokenInputEditor aria-label="Prompt" placeholder="Ask anything" />
  </TokenInput>
  <button type="button" onmousedown={(event) => event.preventDefault()} onclick={attach}>Attach README</button>
  <p class="muted" data-log>{log || toText(value)}</p>
</div>

<!--
  Mixed text and tokens with @bevelo/vue: a default slot switches TokenInput to
  segments. Attach inserts a file token at the caret, Backspace at the start of
  the editor removes the token before it, Enter sends.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { TokenInput, TokenInputEditor, TokenInputToken, TokenInputTokenRemove, toText } from "@bevelo/vue";
  import type { TokenInputSegmentsApi, TokenInputValue } from "@bevelo/vue";

  const value = ref<TokenInputValue>(["Explain ", { type: "file", value: "src/routes.ts", label: "routes.ts" }]);
  const prompt = ref<{ api: TokenInputSegmentsApi } | null>(null);
  const log = ref("");

  function attach(): void {
    prompt.value?.api.insert({ type: "file", value: "README.md", label: "README.md" });
  }

  function send(next: TokenInputValue): void {
    log.value = "Sent " + toText(next);
  }
</script>

<template>
  <div class="stack">
    <TokenInput ref="prompt" v-model="value" label="Prompt" @submit="send">
      <template #token="{ token }">
        <TokenInputToken>{{ token.label }}<TokenInputTokenRemove /></TokenInputToken>
      </template>
      <TokenInputEditor aria-label="Prompt" placeholder="Ask anything" />
    </TokenInput>
    <button type="button" @mousedown.prevent @click="attach">Attach README</button>
    <p class="muted" data-log>{{ log || toText(value) }}</p>
  </div>
</template>

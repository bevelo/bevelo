<!--
  The Vue version of components/token-input/react/basic.tsx (token-input-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import { TokenInput } from "@bevelo/vue";
  import type { Token } from "@bevelo/core";

  const tokens = ref<Token[]>([
    { id: "design", label: "design" },
    { id: "api", label: "api" },
  ]);
  const summary = computed(
    () => tokens.value.length + " tokens: " + tokens.value.map((token) => token.label).join(", "),
  );

  function changed(next: readonly Token[]): void {
    tokens.value = [...next];
  }
</script>

<template>
  <div class="stack">
    <TokenInput
      label="Labels"
      placeholder="Type a label and press Enter"
      :tokens="tokens"
      @change="changed"
    />
    <p class="muted" data-log>{{ summary }}</p>
  </div>
</template>

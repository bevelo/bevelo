<!--
  The Vue version of components/avatar/react/broken-source.tsx (avatar-broken-source): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Avatar } from "@bevelo/vue";

  const status = ref("loading");

  function changed(next: string): void {
    status.value = next;
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <Avatar
        src="/a-file-that-is-not-there.png"
        name="Mira Patel"
        @status-change="changed"
      />
      <p data-log>image status: {{ status }}</p>
    </div>
    <p class="muted">On a successful image the same log would read loaded.</p>
  </div>
</template>

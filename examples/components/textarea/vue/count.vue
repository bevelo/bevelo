<!--
  The Vue version of components/textarea/react/count.tsx (textarea-count): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Textarea } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Textarea
      label="Summary"
      :rows="3"
      :max-length="120"
      show-count
      default-value="The queue drained twice as fast after the retry window was cut to thirty seconds."
    />
    <p class="muted">
      Delete some text: the count drops. Type past 120 characters: the field refuses the input.
    </p>
  </div>
</template>

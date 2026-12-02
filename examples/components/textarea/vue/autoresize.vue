<!--
  The Vue version of components/textarea/react/autoresize.tsx (textarea-autoresize): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Textarea } from "@bevelo/vue";
</script>

<template>
  <div class="stack">
    <Textarea
      label="What changed?"
      placeholder="Start typing; the box follows the text."
      :rows="1"
      auto-resize
    />
    <p class="muted">
      rows still sets the attribute, but the measured height overwrites it as soon as the
      field is fitted.
    </p>
  </div>
</template>

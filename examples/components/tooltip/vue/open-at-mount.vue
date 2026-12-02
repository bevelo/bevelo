<!--
  The Vue version of components/tooltip/react/open-at-mount.tsx (tooltip-open-at-mount): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Tooltip } from "@bevelo/vue";

  const anchor = ref<HTMLButtonElement | null>(null);

  function anchorEl(): Element | undefined {
    return anchor.value ?? undefined;
  }
</script>

<template>
  <div class="row">
    <button ref="anchor" type="button">Export</button>
    <Tooltip
      label="Writes a PDF next to the original file"
      placement="bottom"
      default-open
      :anchor="anchorEl"
    />
  </div>
</template>

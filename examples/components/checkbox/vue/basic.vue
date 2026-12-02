<!--
  The Vue version of components/checkbox/react/basic.tsx (checkbox-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Checkbox } from "@bevelo/vue";

  const last = ref("checked");

  function changed(checked: boolean): void {
    last.value = checked ? "checked" : "unchecked";
  }
</script>

<template>
  <div class="stack">
    <Checkbox
      label="Email me a weekly summary"
      :default-checked="true"
      @change="changed"
    />
    <p class="muted" data-log>Last reported: {{ last }}</p>
  </div>
</template>

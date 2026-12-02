<!--
  The Vue version of components/checkbox-group/react/custom.tsx (checkbox-group-custom): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { icon } from "@bevelo/icons";
  import { CheckboxGroup } from "@bevelo/vue";

  const value = ref<string[]>(["write"]);
  const items = [
    { id: "read", label: "Read", icon: [icon("eye")] },
    { id: "write", label: "Write", icon: [icon("edit")] },
  ];
</script>

<template>
  <div class="stack">
    <CheckboxGroup label="Abilities" :items="items" v-model="value" />
    <p data-log>value: {{ value.join(", ") || "nothing chosen" }}</p>
  </div>
</template>

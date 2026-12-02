<!--
  The Vue version of components/checkbox-group/react/controlled.tsx (checkbox-group-controlled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { CheckboxGroup } from "@bevelo/vue";

  const permissions = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
  ];
  const value = ref<string[]>(["read", "write"]);

  function selectAll(): void {
    value.value = permissions.map((item) => item.id);
  }

  function clear(): void {
    value.value = [];
  }
</script>

<template>
  <div class="stack">
    <CheckboxGroup
      label="Permissions"
      :items="permissions"
      v-model="value"
    />
    <div class="row">
      <button type="button" @click="selectAll">Select all</button>
      <button type="button" @click="clear">Clear</button>
    </div>
    <p data-log>value: {{ value.length === 0 ? "nothing chosen" : value.join(", ") }}</p>
  </div>
</template>

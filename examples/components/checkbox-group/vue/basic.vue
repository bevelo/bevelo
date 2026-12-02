<!--
  The Vue version of components/checkbox-group/react/basic.tsx (checkbox-group-basic): the same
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
  const defaults = ["read"];
  const value = ref<string[]>(["read"]);

  function changed(next: string[]): void {
    value.value = next;
  }
</script>

<template>
  <div class="stack">
    <CheckboxGroup
      label="Permissions"
      :items="permissions"
      :default-value="defaults"
      @change="changed"
    />
    <p data-log>value: {{ value.length === 0 ? "nothing chosen" : value.join(", ") }}</p>
  </div>
</template>

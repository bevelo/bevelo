<!--
  The Vue version of components/checkbox-group/react/disabled.tsx (checkbox-group-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { CheckboxGroup } from "@bevelo/vue";

  const groupDisabled = ref(false);
  const items = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings", disabled: true },
  ];

  function toggleGroup(): void {
    groupDisabled.value = !groupDisabled.value;
  }
</script>

<template>
  <div class="stack">
    <CheckboxGroup
      label="Permissions"
      :items="items"
      :default-value="['read']"
      :disabled="groupDisabled"
    />
    <div class="row">
      <button type="button" @click="toggleGroup">
        {{ groupDisabled ? "Enable the group" : "Disable the group" }}
      </button>
      <span class="muted">Admin is always disabled</span>
    </div>
  </div>
</template>

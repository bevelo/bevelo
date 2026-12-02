<!--
  The Vue version of components/checkbox/react/indeterminate.tsx (checkbox-indeterminate): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Checkbox } from "@bevelo/vue";

  const permissions = ["Read", "Write", "Admin"];
  const selected = ref(["Read"]);
  const all = computed(() => selected.value.length === permissions.length);
  const mixed = computed(() => selected.value.length > 0 && !all.value);

  function parentChanged(checked: boolean): void {
    selected.value = checked ? [...permissions] : [];
  }

  function childChanged(permission: string, checked: boolean): void {
    selected.value = checked
      ? [...selected.value, permission]
      : selected.value.filter((entry) => entry !== permission);
  }
</script>

<template>
  <div class="stack">
    <Checkbox
      label="All permissions"
      :checked="all"
      :indeterminate="mixed"
      @change="parentChanged"
    />
    <div class="stack">
      <Checkbox
        v-for="permission in permissions"
        :key="permission"
        :label="permission"
        :checked="selected.includes(permission)"
        @change="(next) => childChanged(permission, next)"
      />
    </div>
    <p class="muted" data-log>{{ selected.length }} of {{ permissions.length }} selected</p>
  </div>
</template>

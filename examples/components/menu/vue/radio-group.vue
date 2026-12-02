<!--
  The Vue version of components/menu/react/radio-group.tsx: two radio groups
  whose choice is the host's, reported through the menu's `change` event.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Menu } from "@bevelo/vue";
  import type { MenuItem } from "@bevelo/core";

  const POSITIONS = ["Top", "Bottom", "Right"];
  const DENSITIES = ["Compact", "Comfortable"];

  const trigger = ref<HTMLButtonElement | null>(null);
  const open = ref(false);
  const position = ref("bottom");
  const density = ref("comfortable");
  const log = ref("nothing chosen yet");

  const radios = (options: readonly string[], current: string): MenuItem[] =>
    options.map((option) => ({
      id: option.toLowerCase(),
      label: option,
      kind: "radio",
      checked: option.toLowerCase() === current,
    }));

  const items = computed<MenuItem[]>(() => [
    { id: "position", label: "Position", kind: "group", children: radios(POSITIONS, position.value) },
    { id: "separator", label: "", kind: "separator" },
    { id: "density", label: "Density", kind: "group", children: radios(DENSITIES, density.value) },
  ]);

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(value: string): void {
    if (POSITIONS.some((option) => option.toLowerCase() === value)) {
      position.value = value;
      log.value = `Panel at the ${value}`;
    } else {
      density.value = value;
      log.value = `${value} density`;
    }
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = !open">Panel</button>
    </div>
    <Menu v-model:open="open" label="Panel" :anchor="anchor" :items="items" @change="changed" />
    <p class="muted" data-log>{{ log }}</p>
  </div>
</template>

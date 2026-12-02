<!--
  The Vue version of components/listbox/react/basic.tsx (listbox-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Listbox } from "@bevelo/vue";

  const options = [
    { value: "apple", label: "Apple" },
    { value: "pear", label: "Pear" },
    { value: "plum", label: "Plum" },
    { value: "peach", label: "Peach" },
  ];
  const value = ref("nothing selected");

  function changed(next: string | string[] | undefined): void {
    if (next === undefined) {
      value.value = "nothing selected";
    } else if (Array.isArray(next)) {
      value.value = next.length === 0 ? "nothing selected" : next.join(", ");
    } else {
      value.value = next;
    }
  }
</script>

<template>
  <div class="stack">
    <Listbox label="Fruit" :options="options" @change="changed" />
    <p data-log class="muted">{{ value }}</p>
  </div>
</template>

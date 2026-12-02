<!--
  The Vue version of components/popover/react/basic.tsx (popover-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Popover } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const open = ref(false);
  const log = ref("nothing opened yet");
  const trigger = ref<HTMLButtonElement | null>(null);
  const body: Child[] = [
    { tag: "p", children: ["Dispatched on Tuesday. Two of the three parcels are on the van."] },
    { tag: "a", attrs: { href: "#popover-basic" }, children: ["Track it"] },
  ];

  function anchor(): Element | undefined {
    return trigger.value ?? undefined;
  }

  function changed(next: boolean): void {
    open.value = next;
    log.value = next ? "open" : "closed by the user";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <button ref="trigger" type="button" @click="open = true">Show details</button>
    </div>
    <Popover
      :open="open"
      label="Delivery details"
      :anchor="anchor"
      :children="body"
      @open-change="changed"
    />
    <p data-log>panel: {{ log }}</p>
  </div>
</template>

<!--
  The Vue version of components/collapsible/react/disabled.tsx (collapsible-disabled): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Collapsible } from "@bevelo/vue";
  import type { Child } from "@bevelo/core";

  const closed: Child[] = ["This content cannot be revealed from the trigger."];
  const locked: Child[] = ["Already open, and the trigger cannot close it."];
</script>

<template>
  <div class="stack">
    <Collapsible label="Unavailable section" disabled :children="closed" />
    <Collapsible label="Locked open section" default-open disabled :children="locked" />
  </div>
</template>

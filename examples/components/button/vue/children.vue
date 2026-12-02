<!--
  The Vue version of components/button/react/children.tsx (button-children): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { Button } from "@bevelo/vue";

  const content = [{ tag: "strong", children: ["Publish"] }, " all changes"];
</script>

<template>
  <div class="row">
    <Button label="Publish" :children="content" />
  </div>
</template>

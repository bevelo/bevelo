<!--
  The Vue version of components/checkbox/react/custom-mark.tsx (checkbox-custom-mark): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { icon } from "@bevelo/icons";
  import { ref } from "vue";
  import { Checkbox } from "@bevelo/vue";

  const watched = ref(false);
  const mark = [icon("star")];
</script>

<template>
  <div class="stack">
    <Checkbox
      label="Watch this repository"
      :indicator="mark"
      v-model="watched"
    />
    <Checkbox label="Watch releases" :indicator="mark" :default-checked="true" />
    <p class="muted" data-log>watching: {{ watched }}</p>
    <p class="muted">
      A screen reader reads the label and the checked state, never the star: the mark is
      decoration, and the label is the checkbox's name.
    </p>
  </div>
</template>

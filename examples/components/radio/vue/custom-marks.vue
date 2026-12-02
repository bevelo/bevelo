<!--
  The Vue version of components/radio/react/custom-marks.tsx (radio-custom-marks): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { icon } from "@bevelo/icons";
  import { Radio } from "@bevelo/vue";

  const value = ref("light");
  const themes = [
    { value: "light", label: "Light", icon: [icon("sun")] },
    { value: "dark", label: "Dark", icon: [icon("moon")] },
    { value: "system", label: "System", icon: [icon("monitor")] },
  ];
</script>

<template>
  <div class="stack">
    <Radio
      label="Theme"
      v-model="value"
      :items="themes"
      :indicator="[icon('check')]"
    />
    <p class="muted" data-log>selected: {{ value }}</p>
    <p class="muted">
      The check is the group's mark; the sun, moon and monitor are each item's icon. Both
      are aria-hidden, so Light, Dark and System remain the accessible names.
    </p>
  </div>
</template>

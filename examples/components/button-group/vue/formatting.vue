<!--
  The Vue version of components/button-group/react/formatting.tsx (button-group-formatting): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { ref } from "vue";
  import { Button } from "@bevelo/vue";

  const log = ref("no command chosen yet");

  const bold = [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["B"] }, " Bold"];
  const italic = [{ tag: "span", attrs: { "aria-hidden": "true" }, children: ["I"] }, " Italic"];
  const underline = [
    { tag: "span", attrs: { "aria-hidden": "true" }, children: ["U"] },
    " Underline",
  ];

  function bolded(): void {
    log.value = "bold";
  }

  function italicized(): void {
    log.value = "italic";
  }

  function underlined(): void {
    log.value = "underline";
  }
</script>

<template>
  <div class="stack">
    <div class="row">
      <div role="group" aria-label="Text formatting" aria-orientation="horizontal" data-attached="">
        <Button label="Bold" :children="bold" @click="bolded" />
        <Button label="Italic" :children="italic" @click="italicized" />
        <Button label="Underline" :children="underline" @click="underlined" />
      </div>
    </div>
    <p data-log class="muted">{{ log }}</p>
  </div>
</template>

<!--
  The Vue version of components/virtual-list/react/render-row.tsx (virtual-list-render-row): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from "vue";
  import { VirtualList } from "@bevelo/vue";

  const wrap = ref<HTMLElement | null>(null);
  const windowText = ref("");
  let observer: MutationObserver | undefined;

  function row(index: number): string[] {
    const invoice = String(index + 1).padStart(4, "0");
    return ["INV-" + invoice + " · £" + ((index % 9) + 1) * 25 + ".00"];
  }

  onMounted(() => {
    const scroller = wrap.value?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const read = (): void => {
      windowText.value = scroller.getAttribute("data-visible") ?? "";
    };
    read();
    observer = new MutationObserver(read);
    observer.observe(scroller, { attributes: true, attributeFilter: ["data-visible"] });
  });
  onUnmounted(() => observer?.disconnect());
</script>

<template>
  <div ref="wrap" class="stack">
    <VirtualList
      label="Invoices, rendered from JSX"
      :count="1000"
      :item-size="28"
      :height="200"
      :render-row="row"
    />
    <p class="muted" data-log>
      rendered window (end exclusive): {{ windowText === "" ? "not measured yet" : windowText }}
    </p>
  </div>
</template>

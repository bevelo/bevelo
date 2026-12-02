<!--
  The Vue version of components/virtual-list/react/scroll-to-index.tsx (virtual-list-scroll-to-index): the same
  props and visible behaviour, using @bevelo/vue. The exposed `api` stands in for React's controller.
-->
<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from "vue";
  import { VirtualList } from "@bevelo/vue";
  import type { VirtualListApi } from "@bevelo/vue";

  const list = ref<{ api: VirtualListApi } | null>(null);
  const wrap = ref<HTMLElement | null>(null);
  const windowText = ref("");
  let observer: MutationObserver | undefined;

  function row(index: number): string[] {
    return ["Invoice " + (index + 1)];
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
    <div class="row">
      <button type="button" @click="list?.api.scrollToIndex(0, 'start')">First row</button>
      <button type="button" @click="list?.api.scrollToIndex(500, 'center')">Row 500 in the centre</button>
      <button type="button" @click="list?.api.scrollToIndex(999, 'end')">Last row</button>
    </div>
    <VirtualList
      ref="list"
      label="Invoices"
      :count="1000"
      :item-size="28"
      :height="200"
      :render-row="row"
    />
    <p class="muted" data-log>
      rendered window: {{ windowText === "" ? "not measured yet" : windowText }}
    </p>
  </div>
</template>

<!--
  The Vue version of components/virtual-list/react/empty.tsx (virtual-list-empty): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from "vue";
  import { VirtualList } from "@bevelo/vue";

  const wrap = ref<HTMLElement | null>(null);
  const windowText = ref("");
  let observer: MutationObserver | undefined;

  onMounted(() => {
    const root = wrap.value;
    if (root === null) {
      return;
    }
    const scroller = root.querySelector<HTMLElement>("[data-visible]");
    if (scroller === null) {
      return;
    }
    const fill = (): void => {
      const empty = scroller.querySelector<HTMLElement>("[data-empty]");
      if (empty !== null && empty.textContent !== "No invoices match this filter") {
        empty.textContent = "No invoices match this filter";
      }
      windowText.value = scroller.getAttribute("data-visible") ?? "";
    };
    fill();
    observer = new MutationObserver(fill);
    observer.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
  });
  onUnmounted(() => observer?.disconnect());
</script>

<template>
  <div ref="wrap" class="stack">
    <VirtualList label="Invoices" :count="0" :item-size="28" :height="80" />
    <p class="muted" data-log>
      data-visible: {{ windowText === "" ? "not measured yet" : windowText }}
    </p>
  </div>
</template>

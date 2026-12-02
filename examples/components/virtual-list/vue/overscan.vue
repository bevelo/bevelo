<!--
  The Vue version of components/virtual-list/react/overscan.tsx (virtual-list-overscan): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { onMounted, onUnmounted, ref } from "vue";
  import { VirtualList } from "@bevelo/vue";

  const wrap = ref<HTMLElement | null>(null);
  const tightWindow = ref("");
  const looseWindow = ref("");
  let observer: MutationObserver | undefined;

  onMounted(() => {
    const root = wrap.value;
    if (root === null) {
      return;
    }
    const scrollers = [...root.querySelectorAll<HTMLElement>("[data-visible]")];
    const fill = (): void => {
      for (const row of root.querySelectorAll<HTMLElement>("[data-index]")) {
        const index = Number(row.dataset.index ?? "");
        if (!Number.isFinite(index)) {
          continue;
        }
        const text = "Invoice " + (index + 1);
        if (row.textContent !== text) {
          row.textContent = text;
        }
      }
      scrollers.forEach((scroller, position) => {
        const text = scroller.getAttribute("data-visible") ?? "";
        if (position === 0) {
          tightWindow.value = text;
        } else {
          looseWindow.value = text;
        }
      });
    };
    fill();
    observer = new MutationObserver(fill);
    observer.observe(root, {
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
    <VirtualList
      label="Invoices, no overscan"
      :count="500"
      :item-size="28"
      :height="140"
      :overscan="0"
    />
    <p class="muted" data-log>
      overscan 0: {{ tightWindow === "" ? "not measured yet" : tightWindow }}
    </p>
    <VirtualList
      label="Invoices, overscan three"
      :count="500"
      :item-size="28"
      :height="140"
      :overscan="3"
    />
    <p class="muted" data-log>
      overscan 3: {{ looseWindow === "" ? "not measured yet" : looseWindow }}
    </p>
  </div>
</template>

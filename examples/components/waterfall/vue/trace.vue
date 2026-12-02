<!--
  The Vue version of components/waterfall/react/trace.tsx (waterfall-trace): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import {
    visibleWaterfallRows,
    Waterfall,
    WaterfallAxis,
    WaterfallBar,
    WaterfallColumnHeader,
    WaterfallHeaderRow,
    WaterfallIndicator,
    WaterfallRow,
    WaterfallRowHeader,
  } from "@bevelo/vue";
  import type { WaterfallApi, WaterfallData } from "@bevelo/vue";

  const trace: WaterfallData = [
    {
      value: "checkout",
      label: "POST /checkout",
      start: 0,
      duration: 920,
      children: [
        { value: "auth", label: "auth.verify", start: 12, duration: 64 },
        {
          value: "cart",
          label: "cart.load",
          start: 80,
          duration: 310,
          children: [
            { value: "cart-db", label: "db.query carts", start: 96, duration: 140 },
            { value: "prices", label: "pricing.quote", start: 240, duration: 136 },
          ],
        },
        {
          value: "payment",
          label: "payments.charge",
          start: 400,
          duration: 470,
          children: [
            { value: "fraud", label: "fraud.score", start: 410, duration: 120 },
            { value: "gateway", label: "gateway.capture", start: 540, duration: 310 },
          ],
        },
        { value: "email", label: "email.enqueue", start: 880, duration: 30 },
      ],
    },
  ];

  const spans = ref<{ api: WaterfallApi } | null>(null);
  const expanded = ref<string[]>(["checkout"]);
  const value = ref<string | null>(null);
  const log = ref("");
  const rows = computed(() => visibleWaterfallRows(trace, expanded.value));

  function selected(next: string): void {
    log.value = `Selected ${next}`;
  }
</script>

<template>
  <div data-slot="stack">
    <div data-slot="controls">
      <button type="button" @click="spans?.api.expandAll()">Expand All</button>
      <button type="button" @click="spans?.api.collapseAll()">Collapse All</button>
    </div>
    <Waterfall
      ref="spans"
      aria-label="Checkout trace"
      :items="trace"
      v-model:expanded="expanded"
      v-model="value"
      @change="selected"
    >
      <WaterfallHeaderRow>
        <WaterfallColumnHeader>Span</WaterfallColumnHeader>
        <WaterfallColumnHeader aria-label="Timeline">
          <WaterfallAxis />
        </WaterfallColumnHeader>
      </WaterfallHeaderRow>
      <WaterfallRow v-for="{ item } in rows" :key="item.value" :value="item.value">
        <WaterfallRowHeader>
          <WaterfallIndicator v-if="item.children"><span aria-hidden="true">›</span></WaterfallIndicator>
          {{ item.label }}
        </WaterfallRowHeader>
        <WaterfallBar />
      </WaterfallRow>
    </Waterfall>
    <p v-if="log" class="muted" data-log>{{ log }}</p>
  </div>
</template>

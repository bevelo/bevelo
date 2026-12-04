<!--
  The Vue version of components/table/react/sortable.tsx (table-sortable): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { computed, ref } from "vue";
  import { Table } from "@bevelo/vue";
  import type { TableSort } from "@bevelo/core";

  const columns = [
    { id: "name", header: "Customer", sortable: true },
    { id: "amount", header: "Amount", kind: "number" as const, sortable: true },
    { id: "date", header: "Issued", kind: "date" as const, sortable: true },
  ];
  const invoices = [
    { id: "inv-1", name: "Ada Lovelace", amount: 1240, date: "2026-03-04" },
    { id: "inv-2", name: "Grace Hopper", amount: 980, date: "2026-02-18" },
    { id: "inv-3", name: "Katherine Johnson", amount: 1610, date: "2026-03-21" },
    { id: "inv-4", name: "Alan Turing", amount: 720, date: "2026-01-30" },
  ];
  const sort = ref<TableSort>({ id: "date", direction: "desc" });

  // The table never sorts: it reports the sort, the host orders the rows.
  const rows = computed(() =>
    [...invoices]
      .sort((left, right) => {
        const a = left[sort.value.id as keyof typeof left];
        const b = right[sort.value.id as keyof typeof right];
        const order =
          typeof a === "number" && typeof b === "number"
            ? a - b
            : String(a).localeCompare(String(b));
        return order * (sort.value.direction === "desc" ? -1 : 1);
      })
      .map((invoice) => ({
        id: invoice.id,
        cells: [invoice.name, "£" + invoice.amount.toFixed(2), invoice.date],
      })),
  );

  function changed(next: TableSort | undefined): void {
    sort.value = next ?? { id: "date", direction: "desc" };
  }
</script>

<template>
  <div class="stack">
    <Table
      label="Invoices, sorted by the host"
      :columns="columns"
      :rows="rows"
      :sorted-by="sort.id"
      :sort-direction="sort.direction"
      @sort-change="changed"
    />
    <p class="muted" data-log>sorted by {{ sort.id }}, {{ sort.direction }}</p>
  </div>
</template>

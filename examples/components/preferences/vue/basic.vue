<!-- Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors. -->
<!--
  The Vue version of components/preferences/react/basic.tsx (preferences-basic): the same
  props and visible behaviour, using @bevelo/vue.
-->
<script setup lang="ts">
  import { createAttributePreference } from "@bevelo/core";
  import { Preferences, SegmentedControl, usePreference } from "@bevelo/vue";

  const view = createAttributePreference({
    key: "bevelo-docs-files-view",
    attribute: "data-view",
    values: ["list", "grid"],
    defaultValue: "list",
  });

  const files = [
    { name: "Q3 roadmap.pdf", detail: "2.4 MB" },
    { name: "Launch checklist.md", detail: "12 KB" },
    { name: "Offsite photos", detail: "24 items" },
    { name: "Brand assets.zip", detail: "18 MB" },
  ];

  const items = [
    { value: "list", label: "List" },
    { value: "grid", label: "Grid" },
  ];
  const state = usePreference(view);

  function choose(next: string): void {
    if (next === "list" || next === "grid") {
      view.set(next);
    }
  }
</script>

<template>
  <Preferences :preferences="[view]">
    <div data-slot="stack">
      <SegmentedControl
        label="View"
        :value="state"
        :items="items"
        @change="choose"
      />
      <ul data-slot="files" aria-label="Files">
        <li v-for="file in files" :key="file.name">
          <span>{{ file.name }}</span>
          <span data-slot="hint">{{ file.detail }}</span>
        </li>
      </ul>
    </div>
  </Preferences>
</template>

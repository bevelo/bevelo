<!--
  The Vue version of components/combobox/react/groups.tsx: a composed combobox
  whose rows sit in labelled groups with separators between them.
-->
<script setup lang="ts">
  import {
    Combobox,
    ComboboxContent,
    ComboboxEmpty,
    ComboboxGroup,
    ComboboxGroupLabel,
    ComboboxInput,
    ComboboxItem,
    ComboboxItemIndicator,
    ComboboxLabel,
    ComboboxList,
    ComboboxSeparator,
    ComboboxTrigger,
  } from "@bevelo/vue";

  const timezones = [
    {
      label: "Americas",
      items: [
        { value: "America/New_York", label: "New York" },
        { value: "America/Chicago", label: "Chicago" },
        { value: "America/Denver", label: "Denver" },
        { value: "America/Los_Angeles", label: "Los Angeles" },
        { value: "America/Sao_Paulo", label: "São Paulo" },
      ],
    },
    {
      label: "Europe",
      items: [
        { value: "Europe/London", label: "London" },
        { value: "Europe/Paris", label: "Paris" },
        { value: "Europe/Berlin", label: "Berlin" },
        { value: "Europe/Madrid", label: "Madrid" },
      ],
    },
    {
      label: "Asia & Pacific",
      items: [
        { value: "Asia/Tokyo", label: "Tokyo" },
        { value: "Asia/Singapore", label: "Singapore" },
        { value: "Asia/Kolkata", label: "Kolkata" },
        { value: "Australia/Sydney", label: "Sydney" },
      ],
    },
  ];
</script>

<template>
  <Combobox>
    <div data-slot="stack">
      <ComboboxLabel>Timezone</ComboboxLabel>
      <div data-slot="row">
        <ComboboxInput placeholder="Search cities…" />
        <ComboboxTrigger aria-label="Show timezones">▾</ComboboxTrigger>
      </div>
    </div>
    <ComboboxContent>
      <ComboboxEmpty>No cities found.</ComboboxEmpty>
      <ComboboxList>
        <template v-for="(group, index) in timezones" :key="group.label">
          <ComboboxSeparator v-if="index > 0" />
          <ComboboxGroup>
            <ComboboxGroupLabel>{{ group.label }}</ComboboxGroupLabel>
            <ComboboxItem v-for="item in group.items" :key="item.value" :value="item.value" :label="item.label">
              {{ item.label }}
              <ComboboxItemIndicator>✓</ComboboxItemIndicator>
            </ComboboxItem>
          </ComboboxGroup>
        </template>
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
</template>

<!--
  The Vue version of components/navigation-menu/react/custom-rendering.tsx: the
  `item` and `panel` scoped slots render each trigger and the open panel as the
  host's own markup.
-->
<script setup lang="ts">
  import { NavigationMenu } from "@bevelo/vue";
  import type { NavigationMenuItem } from "@bevelo/core";

  const links: Record<string, readonly { title: string; href: string }[]> = {
    guides: [
      { title: "Introduction", href: "#" },
      { title: "Installation", href: "#" },
      { title: "Styling", href: "#" },
    ],
    components: [
      { title: "Alert Dialog", href: "#" },
      { title: "Hover Card", href: "#" },
      { title: "Progress", href: "#" },
    ],
  };
  const items: NavigationMenuItem[] = [
    { id: "guides", label: "Guides" },
    { id: "components", label: "Components" },
  ];
</script>

<template>
  <NavigationMenu label="Main" :items="items">
    <template #item="{ item, open }">
      {{ item.label }} <span aria-hidden="true">{{ open ? "−" : "+" }}</span>
    </template>
    <template #panel="{ item }">
      <ul>
        <li v-for="(link, index) in links[item.id]" :key="link.title">
          <a
            :href="link.href"
            data-slot="navigation-menu-link"
            :aria-current="index === 0 ? 'page' : undefined"
          >
            <span>{{ link.title }}</span>
            <span v-if="index === 0" data-slot="hint" data-show="current">You're here</span>
          </a>
        </li>
      </ul>
    </template>
  </NavigationMenu>
</template>

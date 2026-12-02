<!--
  The Svelte port of components/navigation-menu/react/basic.tsx (navigation-menu-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { NavigationMenu } from "@bevelo/svelte";
  import type { NavigationMenuItem } from "@bevelo/core";

  const items: readonly NavigationMenuItem[] = [
    {
      id: "learn",
      label: "Learn",
      content: [
        { tag: "p", children: ["Start here, then read the guides in order."] },
        { tag: "a", attrs: { href: "#learn-getting-started" }, children: ["Getting started"] },
        { tag: "a", attrs: { href: "#learn-tokens" }, children: ["Design tokens"] },
      ],
    },
    {
      id: "components",
      label: "Components",
      content: [
        { tag: "p", children: ["Every component, with its props and examples."] },
        { tag: "a", attrs: { href: "#components-listbox" }, children: ["Listbox"] },
        { tag: "a", attrs: { href: "#components-menu" }, children: ["Menu"] },
      ],
    },
    {
      id: "about",
      label: "About",
      content: [
        { tag: "p", children: ["A small kit built on one runtime, with a React adapter only."] },
      ],
    },
  ];
  let openId = $state<string | undefined>(undefined);

  function changed(next: string | undefined): void {
    openId = next;
  }
</script>

<div class="stack">
  <NavigationMenu label="Documentation" {items} onOpenChange={changed} />
  <p data-log class="muted">open: {openId === undefined ? "none" : openId}</p>
</div>

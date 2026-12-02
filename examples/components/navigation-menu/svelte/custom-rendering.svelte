<!--
  The Svelte port of components/navigation-menu/react/custom-rendering.tsx: the
  `item` and `panel` snippets render each trigger and the open panel as the
  host's own markup.
-->
<script lang="ts">
  import { NavigationMenu } from "@bevelo/svelte";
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

<NavigationMenu label="Main" {items}>
  {#snippet item({ item, open })}{item.label} <span aria-hidden="true">{open ? "−" : "+"}</span>{/snippet}
  {#snippet panel({ item })}
    <ul>
      {#each links[item.id] ?? [] as link, index (link.title)}
        <li>
          <a href={link.href} data-slot="navigation-menu-link" aria-current={index === 0 ? "page" : undefined}>
            <span>{link.title}</span>
            {#if index === 0}<span data-slot="hint" data-show="current">You're here</span>{/if}
          </a>
        </li>
      {/each}
    </ul>
  {/snippet}
</NavigationMenu>

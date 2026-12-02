// The Solid port of components/navigation-menu/react/custom-rendering.tsx: the
// `item` and `panel` render functions put each trigger and the open panel in
// the host's own JSX.
import { For, Show } from "solid-js";
import { NavigationMenu } from "@bevelo/solid";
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

export function Example() {
  return (
    <NavigationMenu
      label="Main"
      items={items}
      item={({ item, open }) => (
        <>
          {item.label} <span aria-hidden="true">{open ? "−" : "+"}</span>
        </>
      )}
      panel={({ item }) => (
        <ul>
          <For each={links[item.id] ?? []}>
            {(link, index) => (
              <li>
                <a
                  href={link.href}
                  data-slot="navigation-menu-link"
                  aria-current={index() === 0 ? "page" : undefined}
                >
                  <span>{link.title}</span>
                  <Show when={index() === 0}>
                    <span data-slot="hint" data-show="current">
                      You're here
                    </span>
                  </Show>
                </a>
              </li>
            )}
          </For>
        </ul>
      )}
    />
  );
}

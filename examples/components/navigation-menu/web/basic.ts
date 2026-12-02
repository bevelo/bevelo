import "@bevelo/web/elements/navigation-menu";

export function mount(root: HTMLElement) {
  const nav = document.createElement("bevelo-navigation-menu");
  nav.label = "Main";
  nav.items = [
    {
      id: "products",
      label: "Products",
      content: [{ tag: "a", attrs: { href: "#analytics" }, children: ["Analytics"] }, { tag: "a", attrs: { href: "#billing" }, children: ["Billing"] }],
    },
    { id: "docs", label: "Docs", content: [{ tag: "a", attrs: { href: "#guides" }, children: ["Guides"] }] },
  ];
  root.append(nav);
}

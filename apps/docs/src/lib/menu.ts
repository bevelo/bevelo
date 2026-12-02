// Ported from the reference docs' lib/menu.ts: the top bar's sections. Ours
// names the same entries; Agents exists here too, and GitHub points at this
// repository.
const menu = [
  { title: "Docs", href: "/docs" },
  { title: "Frameworks", href: "/docs/frameworks" },
  { title: "Components", href: "/docs/components" },
  { title: "Agents", href: "/docs/agents" },
  { title: "Guides", href: "/docs/guides" },
  { title: "GitHub", href: "https://github.com/bevelo/bevelo" },
] as const;

export { menu };

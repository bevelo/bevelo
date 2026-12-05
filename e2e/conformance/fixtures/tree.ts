// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The items every tree implementation renders. Labels, values and order are
// the contract the specs rely on, so change them here and nowhere else.
type TreeFixtureItem = {
  value: string
  label: string
  children?: TreeFixtureItem[]
  disabled?: boolean
  // A link's address. Its label renders as the link.
  href?: string
}

const treeFixture = {
  label: "Files",
  items: [
    {
      value: "src",
      label: "src",
      children: [
        {
          value: "components",
          label: "components",
          children: [
            { value: "button.tsx", label: "button.tsx" },
            { value: "dialog.tsx", label: "dialog.tsx" },
          ],
        },
        { value: "index.ts", label: "index.ts" },
        { value: "draft.ts", label: "draft.ts", disabled: true },
      ],
    },
    {
      value: "docs",
      label: "docs",
      children: [{ value: "intro.md", label: "intro.md" }],
    },
    { value: "package.json", label: "package.json" },
  ] satisfies TreeFixtureItem[] as TreeFixtureItem[],
}

// What the fixture's status region shows after a change, like "expanded src,docs".
function describeTree(kind: string, value: string | readonly string[] | null) {
  const shown =
    value === null
      ? "none"
      : typeof value === "string"
        ? value
        : value.length
          ? value.join(",")
          : "none"
  return `${kind} ${shown}`
}

// A tree of links, like a docs sidebar: no selection, and the current page marked.
const treeLinksFixture = {
  label: "Docs",
  items: [
    {
      value: "start",
      label: "Getting started",
      children: [
        { value: "installation", label: "Installation", href: "#installation" },
        { value: "usage", label: "Usage", href: "#usage" },
      ],
    },
    {
      value: "components",
      label: "Components",
      children: [{ value: "tree", label: "Tree", href: "#tree" }],
    },
  ],
}

// The options the tree fixture reads from the URL.
function treeOptions() {
  const params = new URLSearchParams(location.search)
  const list = (name: string) => params.get(name)?.split(",").filter(Boolean)
  const mode = (params.get("selection") ?? "single") as
    "none" | "single" | "multiple"
  const selected = list("default")
  return {
    mode,
    defaultValue:
      mode === "multiple" ? (selected ?? []) : (selected?.[0] ?? null),
    defaultExpanded: list("expanded") ?? [],
    checkable: params.has("checkable"),
    checkStrategy: (params.get("strategy") ?? "leaf") as
      "leaf" | "trunk" | "branch" | "independent",
    current: params.get("current") ?? undefined,
    activation: (params.get("activation") ?? "manual") as
      "automatic" | "manual",
    disabled: params.has("disabled"),
    keepMounted: params.has("keep-mounted"),
    hiddenUntilFound: params.has("hidden-until-found"),
    cancel: params.get("cancel"),
  }
}

export {
  describeTree,
  treeFixture,
  type TreeFixtureItem,
  treeLinksFixture,
  treeOptions,
}

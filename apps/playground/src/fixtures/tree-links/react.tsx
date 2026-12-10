// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Tree } from "@bevelo/react/tree"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { treeLinksFixture } from "../../../tests/fixtures/tree"
import { Items } from "../sdk-tree/react"

// A tree of links, rendered with the tree fixture's classes. The current page follows the address.
function Fixture() {
  const [current, setCurrent] = React.useState(
    location.hash.slice(1) || "usage"
  )
  React.useEffect(() => {
    const changed = () => setCurrent(location.hash.slice(1))
    window.addEventListener("hashchange", changed)
    return () => window.removeEventListener("hashchange", changed)
  }, [])
  return (
    <div className="fixture">
      <button>Before</button>
      <Tree
        className="tree"
        aria-label={treeLinksFixture.label}
        items={treeLinksFixture.items}
        mode="none"
        current={current}
      >
        <Items items={treeLinksFixture.items} checkable={false} />
      </Tree>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {current}
      </output>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>
  )
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "tree-links",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: tree-links",
  source: "source-kit:apps/playground/src/fixtures/tree-links/react.tsx",
};

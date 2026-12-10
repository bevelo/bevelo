// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  createTreeController,
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemCheckbox,
  TreeItemIndicator,
  TreeItemLabel,
} from "@bevelo/react/tree"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  describeTree,
  treeFixture,
  type TreeFixtureItem,
} from "../../../tests/fixtures/tree"
import { treeOptions } from "../../../tests/fixtures/page"

const controller = createTreeController()

function Items({
  items,
  checkable,
}: {
  items: TreeFixtureItem[]
  checkable: boolean
}) {
  return items.map((item) => (
    <TreeItem
      key={item.value}
      className="tree-item"
      value={item.value}
      disabled={item.disabled}
    >
      {item.children && (
        <TreeItemIndicator className="tree-indicator">▸</TreeItemIndicator>
      )}
      {checkable && <TreeItemCheckbox className="tree-checkbox" />}
      <TreeItemLabel
        className="tree-label"
        render={item.href ? <a href={item.href} /> : undefined}
      >
        {item.label}
      </TreeItemLabel>
      {item.children && (
        <TreeGroup className="tree-group">
          <Items items={item.children} checkable={checkable} />
        </TreeGroup>
      )}
    </TreeItem>
  ))
}

function Fixture() {
  const [action, setAction] = React.useState("")
  const { cancel, checkboxes, ...options } = treeOptions()
  return (
    <div className="fixture">
      <button>Before</button>
      <Tree
        className="tree"
        aria-label={treeFixture.label}
        controller={controller}
        {...options}
        checkboxes={checkboxes}
        onValueChange={(value) => setAction(describeTree("selected", value))}
        onChange={(expanded, details) => {
          if (
            cancel &&
            expanded.includes(cancel) &&
            !controller.isExpanded(cancel)
          ) {
            return details.cancel()
          }
          setAction(describeTree("expanded", expanded))
        }}
        onCheckedChange={(checked) =>
          setAction(describeTree("checked", checked))
        }
        onAction={(value) => setAction(describeTree("action", value))}
      >
        <Items items={treeFixture.items} checkable={checkboxes} />
      </Tree>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => controller.expandAll()}>Expand all</button>
      <button onClick={() => controller.collapseAll()}>Collapse all</button>
      <button onClick={() => controller.reveal("dialog.tsx")}>
        Reveal dialog
      </button>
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

export { Fixture, Items, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "sdk-tree",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: tree",
  source: "source-kit:apps/playground/src/fixtures/tree/react.tsx",
};

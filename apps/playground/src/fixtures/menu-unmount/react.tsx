// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@bevelo/react/menu"
import * as React from "react"
import { createRoot } from "react-dom/client"

function Fixture() {
  const [open, setOpen] = React.useState(false)
  return (
    <div className="fixture">
      <button>Before</button>
      <Menu open={open} onOpenChange={setOpen}>
        <MenuTrigger>Actions</MenuTrigger>
        {open && (
          <MenuContent className="popup fill-in">
            <MenuItem className="item" value="rename">
              Rename
            </MenuItem>
            <MenuItem className="item" value="delete">
              Delete
            </MenuItem>
          </MenuContent>
        )}
      </Menu>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />)
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "menu-unmount",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: menu-unmount",
  source: "source-kit:apps/playground/src/fixtures/menu-unmount/react.tsx",
};

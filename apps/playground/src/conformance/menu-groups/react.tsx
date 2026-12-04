// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuTrigger } from "@bevelo/react/menu";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { onItemsChange } from "../../../../../e2e/conformance/fixtures/items";
import { changedMenuGroups, menuGroups } from "../../../../../e2e/conformance/fixtures/menu-groups";
import "../menu/styles.css";

// Groups of items the specs reorder while the menu is open.
function Fixture() {
  const [groups, setGroups] = React.useState(menuGroups);
  React.useEffect(() => onItemsChange(changedMenuGroups, setGroups), []);
  return (
    <div className="fixture">
      <button>Before</button>
      <Menu>
        <MenuTrigger>Actions</MenuTrigger>
        <MenuContent className="popup">
          {groups.map((group) => (
            <MenuGroup key={group.label}>
              <MenuGroupLabel>{group.label}</MenuGroupLabel>
              {group.items.map((item) => (
                <MenuItem key={item.value} value={item.value}>
                  {item.label}
                </MenuItem>
              ))}
            </MenuGroup>
          ))}
        </MenuContent>
      </Menu>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };

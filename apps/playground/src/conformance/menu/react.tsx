// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
  createMenuController,
} from "@bevelo/react/menu";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { menuOptions } from "../../../../../e2e/conformance/fixtures/menu";
import "./styles.css";

const controller = createMenuController();

// Counts React commits inside the menu, so specs can check highlight changes skip rendering.
const counter = { commits: 0 };
(window as unknown as { __menuCommits: typeof counter }).__menuCommits = counter;

function Fixture() {
  const [action, setAction] = React.useState("");
  return (
    <div className="fixture">
      <button>Before</button>
      <React.Profiler id="menu" onRender={() => counter.commits++}>
        <Menu onAction={setAction} controller={controller} {...menuOptions()}>
          <MenuTrigger>File</MenuTrigger>
          <MenuContent className="popup">
            <MenuItem value="new" shortcut="mod+n">
              New file
            </MenuItem>
            <MenuItem value="open" shortcut="mod+o">
              Open…
            </MenuItem>
            <MenuItem value="save" disabled>
              Save
            </MenuItem>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>View</MenuGroupLabel>
              <MenuCheckboxItem value="sidebar" defaultChecked>
                Show sidebar
              </MenuCheckboxItem>
              <MenuCheckboxItem value="statusbar">Show status bar</MenuCheckboxItem>
            </MenuGroup>
            <MenuSeparator />
            <MenuRadioGroup defaultValue="name">
              <MenuGroupLabel>Sort by</MenuGroupLabel>
              <MenuRadioItem value="name">Name</MenuRadioItem>
              <MenuRadioItem value="date">Date</MenuRadioItem>
              <MenuRadioItem value="size">Size</MenuRadioItem>
            </MenuRadioGroup>
            <MenuSeparator />
            <MenuSub>
              <MenuSubTrigger>Share</MenuSubTrigger>
              <MenuSubContent>
                <MenuItem value="email">Email</MenuItem>
                <MenuItem value="link">Copy link</MenuItem>
                <MenuSub>
                  <MenuSubTrigger>More</MenuSubTrigger>
                  <MenuSubContent>
                    <MenuItem value="embed">Embed</MenuItem>
                  </MenuSubContent>
                </MenuSub>
              </MenuSubContent>
            </MenuSub>
            <MenuItem value="delete">Delete</MenuItem>
          </MenuContent>
        </Menu>
      </React.Profiler>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => controller.open()}>Open with controller</button>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { Fixture, mount };

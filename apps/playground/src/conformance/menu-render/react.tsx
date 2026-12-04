// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuTrigger } from "@bevelo/react/menu";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../menu/styles.css";

// Bevelo's menu items take no `render` or `className`, so the items the specs
// render as a link, through a render function or with a class function are
// plain items here, and those specs are marked fixme.
const renders = { watched: 0, plain: 0 };
(window as unknown as { __renders: typeof renders }).__renders = renders;

function Fixture() {
  const [action, setAction] = React.useState("");
  return (
    <div className="fixture">
      <button>Before</button>
      <Menu onAction={setAction}>
        <MenuTrigger>File</MenuTrigger>
        <MenuContent className="popup">
          <MenuItem value="docs">Docs</MenuItem>
          <MenuItem value="watched">Watched</MenuItem>
          <MenuItem value="plain">Plain</MenuItem>
          <MenuCheckboxItem value="pinned">Pinned</MenuCheckboxItem>
        </MenuContent>
      </Menu>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };

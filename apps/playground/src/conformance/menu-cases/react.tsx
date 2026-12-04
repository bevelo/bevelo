// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@bevelo/react/menu";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../menu/styles.css";

function Fixture() {
  const [action, setAction] = React.useState("");
  const [selections, setSelections] = React.useState(0);
  const [align, setAlign] = React.useState("left");
  const [open, setOpen] = React.useState(false);
  // Specs close the controlled menu from outside it.
  (window as unknown as { __closeControlled: () => void }).__closeControlled = () => setOpen(false);
  return (
    <div className="fixture">
      <button>Before</button>
      <Menu onAction={setAction}>
        <MenuTrigger>Edit</MenuTrigger>
        <MenuContent className="popup">
          <MenuItem
            value="pin"
            onSelect={(event) => {
              event.preventDefault();
              setSelections((count) => count + 1);
            }}
          >
            Pin
          </MenuItem>
          <MenuItem value="zoom" closeOnSelect={false}>
            Zoom in
          </MenuItem>
          <MenuItem value="erase" shortcut="mod+backspace">
            Erase
          </MenuItem>
          <MenuItem value="window" shortcut="alt+n">
            New window
          </MenuItem>
          <MenuSeparator />
          <MenuCheckboxItem value="autosave" closeOnSelect>
            Autosave
          </MenuCheckboxItem>
          <MenuCheckboxItem value="pinned" checked>
            Pinned
          </MenuCheckboxItem>
          <MenuRadioGroup value={align} onChange={setAlign}>
            <MenuGroupLabel>Align</MenuGroupLabel>
            <MenuRadioItem value="left">Left</MenuRadioItem>
            <MenuRadioItem value="right">Right</MenuRadioItem>
          </MenuRadioGroup>
          <MenuSub>
            <MenuSubTrigger disabled>Share</MenuSubTrigger>
            <MenuSubContent>
              <MenuItem value="email">Email</MenuItem>
            </MenuSubContent>
          </MenuSub>
          <MenuSub loop={false}>
            <MenuSubTrigger>More</MenuSubTrigger>
            <MenuSubContent>
              <MenuItem value="first">First</MenuItem>
              <MenuItem value="last">Last</MenuItem>
            </MenuSubContent>
          </MenuSub>
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger>Offsets</MenuTrigger>
        <MenuContent className="popup" offset={8} alignOffset={-4} padding={24}>
          <MenuItem value="one">One</MenuItem>
          <MenuItem value="two">Two</MenuItem>
        </MenuContent>
      </Menu>
      <Menu open={open} onOpenChange={setOpen}>
        <MenuTrigger>Controlled</MenuTrigger>
        <MenuContent className="popup">
          <MenuItem
            value="done"
            onSelect={(event) => {
              event.preventDefault();
              setOpen(false);
            }}
          >
            Done
          </MenuItem>
          <MenuItem value="later">Later</MenuItem>
        </MenuContent>
      </Menu>
      <button onClick={() => setAlign("right")}>Align right</button>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output role="status" aria-label="Selections">
        {selections}
      </output>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };

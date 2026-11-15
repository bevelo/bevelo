// A compound menu written the reference way: parts in, selection out.
//
// The parts describe the item model; @ui-kit/core's menu owns the panel, roving
// focus, keyboard activation and dismissal. Enter on the focused item reports
// its value through onAction, exactly as a click does.

import { useState } from "react";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-kit/react";

/** A command menu opened from the keyboard, reporting the chosen command. */
export function EditorMenu() {
  const [log, setLog] = useState("no command yet");
  return (
    <div className="stack">
      <Menu onAction={(value) => setLog("ran " + value)} label="Editor">
        <MenuTrigger>Edit</MenuTrigger>
        <MenuContent>
          <MenuItem value="undo" shortcut="Mod+Z">
            Undo
          </MenuItem>
          <MenuItem value="redo" shortcut="Mod+Shift+Z">
            Redo
          </MenuItem>
          <MenuSeparator />
          <MenuItem value="find">Find</MenuItem>
        </MenuContent>
      </Menu>
      <p data-log>{log}</p>
    </div>
  );
}

export const menuPartsExample = {
  id: "compat-menu-parts",
  title: "Compound menu, keyboard first",
  description:
    "The trigger is a real button with aria-haspopup/aria-expanded, the panel is the core menu (roving focus, arrows, Escape), and onAction reports the chosen value.",
  render: () => <EditorMenu />,
} as const;

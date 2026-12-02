"use client"

import { Toolbar } from "@bevelo/react/toolbar";
import { ToolbarButtonPart, ToolbarGroupPart, ToolbarSeparatorPart } from "@bevelo/react/toolbar/parts";
import {
  ClipboardIcon,
  CopyIcon,
  RedoIcon,
  ScissorsIcon,
  UndoIcon,
} from "lucide-react"
import { useLog } from "../../../shared/react/log"

const clipboard = [
  { label: "Cut", icon: ScissorsIcon },
  { label: "Copy", icon: CopyIcon },
  { label: "Paste", icon: ClipboardIcon },
]

function Example() {
  const log = useLog()
  return (
    <Toolbar aria-label="Edit">
      <ToolbarGroupPart aria-label="Clipboard">
        {clipboard.map(({ label, icon: Icon }) => (
          <ToolbarButtonPart
            key={label}
            aria-label={label}
            onClick={() => log(label)}
          >
            <Icon aria-hidden="true" />
          </ToolbarButtonPart>
        ))}
      </ToolbarGroupPart>
      <ToolbarSeparatorPart />
      <ToolbarGroupPart disabled aria-label="History">
        <ToolbarButtonPart aria-label="Undo">
          <UndoIcon aria-hidden="true" />
        </ToolbarButtonPart>
        <ToolbarButtonPart aria-label="Redo">
          <RedoIcon aria-hidden="true" />
        </ToolbarButtonPart>
      </ToolbarGroupPart>
    </Toolbar>
  )
}

export { Example }

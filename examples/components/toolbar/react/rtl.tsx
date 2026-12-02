"use client"

import { Toggle, ToggleIcon } from "@bevelo/react/toggle"
import { Toolbar } from "@bevelo/react/toolbar";
import { ToolbarButtonPart, ToolbarSeparatorPart } from "@bevelo/react/toolbar/parts";
import { BoldIcon, ItalicIcon, LinkIcon } from "lucide-react"

function Example() {
  return (
    <div dir="rtl">
      <Toolbar aria-label="تنسيق">
        <Toggle aria-label="غامق">
          <ToggleIcon>
            <BoldIcon />
          </ToggleIcon>
        </Toggle>
        <Toggle aria-label="مائل">
          <ToggleIcon>
            <ItalicIcon />
          </ToggleIcon>
        </Toggle>
        <ToolbarSeparatorPart />
        <ToolbarButtonPart aria-label="إدراج رابط">
          <LinkIcon aria-hidden="true" />
        </ToolbarButtonPart>
      </Toolbar>
    </div>
  )
}

export { Example }

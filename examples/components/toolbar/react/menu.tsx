// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import { Menu, MenuContent, MenuItem, MenuTrigger } from "@bevelo/react"
import { Toolbar } from "@bevelo/react/toolbar";
import { ToolbarButtonPart } from "@bevelo/react/toolbar/parts";
import { ChevronDownIcon } from "lucide-react"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()
  return (
    <Toolbar aria-label="Document">
      <ToolbarButtonPart onClick={() => log("Saved")}>Save</ToolbarButtonPart>
      <Menu onAction={(value) => log(`Shared by ${value}`)}>
        <ToolbarButtonPart render={<MenuTrigger />}>
          Share
          <ChevronDownIcon aria-hidden="true" />
        </ToolbarButtonPart>
        <MenuContent>
          <MenuItem value="email">Email</MenuItem>
          <MenuItem value="link">Copy Link</MenuItem>
        </MenuContent>
      </Menu>
      <ToolbarButtonPart onClick={() => log("Printed")}>Print</ToolbarButtonPart>
    </Toolbar>
  )
}

export { Example }

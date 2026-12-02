"use client"

import { Toolbar } from "@bevelo/react/toolbar";
import { ToolbarButtonPart } from "@bevelo/react/toolbar/parts";
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()
  return (
    <Toolbar aria-label="Message">
      <ToolbarButtonPart onClick={() => log("Reply")}>Reply</ToolbarButtonPart>
      <ToolbarButtonPart disabled onClick={() => log("Archive")}>
        Archive
      </ToolbarButtonPart>
      <ToolbarButtonPart
        disabled
        focusableWhenDisabled={false}
        onClick={() => log("Delete")}
      >
        Delete
      </ToolbarButtonPart>
    </Toolbar>
  )
}

export { Example }

// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import { Toolbar } from "@bevelo/react/toolbar";
import { ToolbarButtonPart, ToolbarLinkPart, ToolbarSeparatorPart } from "@bevelo/react/toolbar/parts";
import { CheckIcon, MessageSquareIcon } from "lucide-react"
import type * as React from "react"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()
  const follow = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    event.preventDefault()
    log(`Opened ${event.currentTarget.textContent}`)
  }
  return (
    <Toolbar aria-label="Pull request">
      <ToolbarButtonPart aria-label="Approve" onClick={() => log("Approved")}>
        <CheckIcon aria-hidden="true" />
      </ToolbarButtonPart>
      <ToolbarButtonPart aria-label="Comment" onClick={() => log("Comment")}>
        <MessageSquareIcon aria-hidden="true" />
      </ToolbarButtonPart>
      <ToolbarSeparatorPart />
      <ToolbarLinkPart href="#files" onClick={follow}>
        Files Changed
      </ToolbarLinkPart>
      <ToolbarLinkPart href="#checks" onClick={follow}>
        Checks
      </ToolbarLinkPart>
    </Toolbar>
  )
}

export { Example }

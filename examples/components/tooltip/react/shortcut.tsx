"use client"

import { useShortcut, useShortcutHint } from "@bevelo/react/shortcuts"
import {
  Tooltip,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
} from "@bevelo/react"
import { SaveIcon } from "lucide-react"
import { useLog } from "../../../shared/react/log"

function Example() {
  const log = useLog()
  const save = useShortcutHint("mod+s")
  const share = useShortcutHint("mod+shift+e")
  useShortcut("mod+s", () => log("Saved"))
  useShortcut("mod+shift+e", () => log("Shared"))

  return (
    <div data-slot="row">
      <Tooltip>
        <TooltipTrigger
          aria-label="Save"
          aria-keyshortcuts={save.ariaKeyshortcuts}
          onClick={() => log("Saved")}
        >
          <SaveIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>
          Save
          <TooltipShortcut>{save.text}</TooltipShortcut>
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          aria-keyshortcuts={share.ariaKeyshortcuts}
          onClick={() => log("Shared")}
        >
          Share
        </TooltipTrigger>
        <TooltipContent>
          Share with your team
          <TooltipShortcut>{share.text}</TooltipShortcut>
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

export { Example }

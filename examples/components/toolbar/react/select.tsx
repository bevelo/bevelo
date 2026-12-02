"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select"
import { Toolbar } from "@bevelo/react/toolbar";
import { ToolbarButtonPart } from "@bevelo/react/toolbar/parts";
import {
  CheckIcon,
  ChevronsUpDownIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react"
import * as React from "react"
import { useLog } from "../../../shared/react/log"

const zooms = ["50%", "75%", "100%", "150%", "200%"]

function Example() {
  const log = useLog()
  const [zoom, setZoom] = React.useState("100%")
  const index = zooms.indexOf(zoom)
  const change = (value: string) => {
    setZoom(value)
    log(`Zoom ${value}`)
  }
  return (
    <Toolbar aria-label="View">
      <ToolbarButtonPart
        aria-label="Zoom out"
        disabled={index === 0}
        onClick={() => change(zooms[index - 1]!)}
      >
        <ZoomOutIcon aria-hidden="true" />
      </ToolbarButtonPart>
      <Select
        value={zoom}
        onChange={(value) => typeof value === "string" && value && change(value)}
      >
        <ToolbarButtonPart render={<SelectTrigger />} aria-label="Zoom">
          <SelectValue />
          <ChevronsUpDownIcon aria-hidden="true" />
        </ToolbarButtonPart>
        <SelectContent>
          {zooms.map((zoom) => (
            <SelectItem key={zoom} value={zoom}>
              {zoom}
              <SelectItemIndicator>
                <CheckIcon aria-hidden="true" />
              </SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ToolbarButtonPart
        aria-label="Zoom in"
        disabled={index === zooms.length - 1}
        onClick={() => change(zooms[index + 1]!)}
      >
        <ZoomInIcon aria-hidden="true" />
      </ToolbarButtonPart>
    </Toolbar>
  )
}

export { Example }

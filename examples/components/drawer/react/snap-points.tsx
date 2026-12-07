// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import * as React from "react"
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
  DrawerTrigger,
} from "@bevelo/react/drawer"
import type { DrawerProps } from "@bevelo/react/drawer"

type Place = DrawerProps["snapPoint"]

const places = [0.4, 0.75, 1]

function label(point: Place): string {
  return typeof point === "number" ? `${Math.round(point * 100)}%` : String(point)
}

function Example() {
  const [place, setPlace] = React.useState<Place>(places[0])
  const [log, setLog] = React.useState("no change yet")
  return (
    <Drawer
      snapPoints={places}
      snapPoint={place}
      handleLabel="Change height"
      onSnapPointChange={(next, details) => {
        setPlace(next)
        setLog(`${label(next)} after "${details.reason}"`)
      }}
    >
      <DrawerTrigger>Open Sheet</DrawerTrigger>
      <DrawerBackdrop />
      <DrawerContent>
        <DrawerHandle />
        <div data-slot="stack">
          <DrawerTitle>Snap points</DrawerTitle>
          <DrawerDescription>Drag the sheet, or focus the handle and use the arrow keys.</DrawerDescription>
        </div>
        <div data-slot="stack">
          <div aria-live="polite">{label(place)}</div>
          <div data-slot="hint">{log}</div>
        </div>
        <div data-slot="stack">
          <DrawerClose data-variant="solid">Done</DrawerClose>
        </div>
      </DrawerContent>
    </Drawer>
  )
}

export { Example }

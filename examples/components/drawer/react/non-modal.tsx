// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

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

const places = [
  { name: "Blue Bottle Coffee", detail: "Coffee · 0.2 mi" },
  { name: "Tartine Bakery", detail: "Bakery · 0.4 mi" },
  { name: "Dolores Park", detail: "Park · 0.5 mi" },
  { name: "Mission Dolores", detail: "Landmark · 0.6 mi" },
  { name: "Ritual Coffee Roasters", detail: "Coffee · 0.7 mi" },
]

function Example() {
  const [destination, setDestination] = React.useState(places[0]?.name ?? "")
  return (
    <div data-slot="stack">
      <ul data-slot="list" aria-label="Places">
        {places.map((place) => (
          <li key={place.name}>
            <button
              type="button"
              aria-pressed={destination === place.name}
              onClick={() => setDestination(place.name)}
            >
              {place.name}
              <span data-slot="hint">{place.detail}</span>
            </button>
          </li>
        ))}
      </ul>
      <Drawer modal={false}>
        <DrawerTrigger>Get Directions</DrawerTrigger>
        <DrawerBackdrop />
        <DrawerContent>
          <DrawerHandle aria-label="Resize" />
          <div data-slot="row">
            <div data-slot="stack">
              <DrawerTitle>To {destination}</DrawerTitle>
              <DrawerDescription>
                12 min walk. Pick another place behind the sheet.
              </DrawerDescription>
            </div>
            <DrawerClose>Done</DrawerClose>
          </div>
          <ol data-slot="stack">
            <li>Head north on Valencia St.</li>
            <li>Turn left onto 18th St.</li>
            <li>Arrive at {destination}.</li>
          </ol>
        </DrawerContent>
      </Drawer>
    </div>
  )
}

export { Example }

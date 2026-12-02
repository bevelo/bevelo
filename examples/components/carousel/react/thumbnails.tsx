"use client"

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselViewport,
} from "@bevelo/react/carousel"
import * as React from "react"

const photos = [
  { name: "Dunes" },
  { name: "Forest" },
  { name: "Glacier" },
  { name: "Canyon" },
  { name: "Meadow" },
  { name: "Harbor" },
]

function Example() {
  const [index, setIndex] = React.useState(0)
  const strip = React.useRef<HTMLDivElement>(null)
  const show = (next: number) => {
    setIndex(next)
    strip.current
      ?.querySelectorAll("button")
      [next]?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }
  return (
    <div data-slot="stack">
      <Carousel aria-label="Photos" index={index} onChange={show}>
        <CarouselViewport>
          <CarouselContent>
            {photos.map((photo) => (
              <CarouselItem key={photo.name}>
                <div data-slot="tile">{photo.name}</div>
              </CarouselItem>
            ))}
          </CarouselContent>
        </CarouselViewport>
      </Carousel>
      <Carousel
        ref={strip}
        aria-label="Thumbnails"
        slidesPerPage="auto"
      >
        <CarouselViewport>
          <CarouselContent>
            {photos.map((photo, slide) => (
              <CarouselItem key={photo.name} aria-label={photo.name}>
                <button
                  type="button"
                  aria-pressed={index === slide}
                  onClick={() => setIndex(slide)}
                >
                  {photo.name}
                </button>
              </CarouselItem>
            ))}
          </CarouselContent>
        </CarouselViewport>
      </Carousel>
    </div>
  )
}

export { Example }

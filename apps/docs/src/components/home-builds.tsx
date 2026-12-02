// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import { resizeRect, snapTo } from "@bevelo/core"
import {
  NumberInput,
  NumberInputControl,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
} from "@bevelo/react/number-input"
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@bevelo/react/slider"
import { Toggle } from "@bevelo/react/toggle"
import { cn } from "cn"
import {
  CircleIcon,
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SquareIcon,
  TypeIcon,
  MoveHorizontalIcon,
} from "lucide-react"
import * as React from "react"
import { Numeral, Title } from "./home-posters"

export type ResizeBox = {
  x: number
  y: number
  width: number
  height: number
}

export type ResizeHandle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw"

const ink = "border border-foreground"
const ring =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-offset-2 has-focus-visible:outline-blue"
const label = "font-mono text-[10px] tracking-[0.06em] uppercase"
const press = cn(
  "inline-flex h-7 min-w-7 shrink-0 cursor-default items-center justify-center gap-1.5 bg-background px-2 font-mono text-[10px] tracking-[0.06em] uppercase select-none hover:bg-foreground/[0.06] data-[state=on]:bg-foreground data-[state=on]:text-background [&_svg]:size-3.5",
  ink,
  ring
)

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi)
}

interface BoardContextValue {
  readonly boxes: Record<string, ResizeBox>
  readonly active: string | null
  readonly startDrag: (
    e: React.PointerEvent,
    key: string,
    handle: "move" | ResizeHandle
  ) => void
  readonly moveByKey: (e: React.KeyboardEvent, key: string) => void
}

const BoardContext = React.createContext<BoardContextValue | null>(null)

function Board({
  boxes: controlledBoxes,
  onBoxesChange,
  defaultBoxes,
  width,
  height,
  scale = 1,
  step = 4,
  min = 40,
  className,
  children,
}: {
  boxes?: Record<string, ResizeBox>
  onBoxesChange?: (boxes: Record<string, ResizeBox>) => void
  defaultBoxes: Record<string, ResizeBox>
  width: number
  height: number
  scale?: number
  step?: number
  min?: number
  className?: string
  children:
    | React.ReactNode
    | ((state: {
        boxes: Record<string, ResizeBox>
        active: string | null
      }) => React.ReactNode)
}) {
  const [uncontrolledBoxes, setUncontrolledBoxes] = React.useState(defaultBoxes)
  const boxes = controlledBoxes ?? uncontrolledBoxes
  const [active, setActive] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState<{ key: string; box: ResizeBox } | null>(null)
  const draftRef = React.useRef<{ key: string; box: ResizeBox } | null>(null)

  const liveBoxes = React.useMemo(
    () => (draft ? { ...boxes, [draft.key]: draft.box } : boxes),
    [boxes, draft]
  )

  const latestRef = React.useRef({
    boxes,
    width,
    height,
    scale,
    step,
    min,
    onBoxesChange,
    isControlled: controlledBoxes !== undefined,
  })
  latestRef.current = {
    boxes,
    width,
    height,
    scale,
    step,
    min,
    onBoxesChange,
    isControlled: controlledBoxes !== undefined,
  }

  const dragRef = React.useRef<{
    key: string
    handle: "move" | ResizeHandle
    startX: number
    startY: number
    origin: ResizeBox
  } | null>(null)

  const commitBoxes = React.useCallback(
    (next: Record<string, ResizeBox>) => {
      if (!latestRef.current.isControlled) {
        setUncontrolledBoxes(next)
      }
      latestRef.current.onBoxesChange?.(next)
    },
    []
  )

  React.useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const { width: w, height: h, scale: s, step: st, min: mn } =
        latestRef.current
      const safeScale = s > 0 ? s : 1
      const dx = (e.clientX - drag.startX) / safeScale
      const dy = (e.clientY - drag.startY) / safeScale
      const o = drag.origin
      let nextBox: ResizeBox
      if (drag.handle === "move") {
        const grid = st > 1 ? st : 1
        nextBox = {
          x: clamp(snapTo(o.x + dx, grid), 0, Math.max(0, w - o.width)),
          y: clamp(snapTo(o.y + dy, grid), 0, Math.max(0, h - o.height)),
          width: o.width,
          height: o.height,
        }
      } else {
        nextBox = resizeRect(
          o,
          drag.handle,
          { x: dx, y: dy },
          {
            min: { width: mn, height: mn },
            bounds: { x: 0, y: 0, width: w, height: h },
            grid: st > 1 ? st : 1,
          }
        )
      }

      const nextDraft = {
        key: drag.key,
        box: nextBox,
      }
      draftRef.current = nextDraft
      setDraft(nextDraft)
    }

    const onPointerUp = () => {
      const drag = dragRef.current
      if (!drag) return
      const d = draftRef.current
      dragRef.current = null
      draftRef.current = null
      setDraft(null)
      setActive(null)
      if (d) {
        commitBoxes({
          ...latestRef.current.boxes,
          [d.key]: d.box,
        })
      }
    }

    const onPointerCancel = () => {
      if (!dragRef.current) return
      dragRef.current = null
      draftRef.current = null
      setDraft(null)
      setActive(null)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dragRef.current) {
        onPointerCancel()
      }
    }

    window.addEventListener("pointermove", onPointerMove)
    window.addEventListener("pointerup", onPointerUp)
    window.addEventListener("pointercancel", onPointerCancel)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("pointerup", onPointerUp)
      window.removeEventListener("pointercancel", onPointerCancel)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [commitBoxes])

  const startDrag = React.useCallback(
    (
      e: React.PointerEvent,
      key: string,
      handle: "move" | ResizeHandle
    ) => {
      if (e.button !== 0) return
      const box = latestRef.current.boxes[key]
      if (!box) return
      e.preventDefault()
      dragRef.current = {
        key,
        handle,
        startX: e.clientX,
        startY: e.clientY,
        origin: { ...box },
      }
      draftRef.current = { key, box: { ...box } }
      setDraft(draftRef.current)
      setActive(key)
    },
    []
  )

  const moveByKey = React.useCallback(
    (e: React.KeyboardEvent, key: string) => {
      const { boxes: cur, width: w, height: h, step: st } = latestRef.current
      const box = cur[key]
      if (!box) return
      const delta = e.shiftKey ? st * 4 : st
      let nx = box.x
      let ny = box.y
      if (e.key === "ArrowLeft") nx -= delta
      else if (e.key === "ArrowRight") nx += delta
      else if (e.key === "ArrowUp") ny -= delta
      else if (e.key === "ArrowDown") ny += delta
      else return
      e.preventDefault()
      nx = clamp(nx, 0, Math.max(0, w - box.width))
      ny = clamp(ny, 0, Math.max(0, h - box.height))
      commitBoxes({ ...cur, [key]: { ...box, x: nx, y: ny } })
    },
    [commitBoxes]
  )

  const ctx = React.useMemo<BoardContextValue>(
    () => ({ boxes: liveBoxes, active, startDrag, moveByKey }),
    [liveBoxes, active, startDrag, moveByKey]
  )

  return (
    <BoardContext.Provider value={ctx}>
      <div className={className}>
        {typeof children === "function" ? children({ boxes: liveBoxes, active }) : children}
      </div>
    </BoardContext.Provider>
  )
}

function BoardBox({
  value,
  style,
  onPointerDown,
  onKeyDown,
  children,
  ...rest
}: React.ComponentPropsWithoutRef<"div"> & { value: string }) {
  const ctx = React.useContext(BoardContext)
  const box = ctx?.boxes[value]
  const dragging = ctx?.active === value
  return (
    <div
      role="button"
      aria-roledescription="box"
      tabIndex={0}
      data-dragging={dragging ? "" : undefined}
      {...rest}
      onPointerDown={(e) => {
        onPointerDown?.(e)
        ctx?.startDrag(e, value, "move")
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e)
        ctx?.moveByKey(e, value)
      }}
      style={{
        position: "absolute",
        left: box ? box.x : 0,
        top: box ? box.y : 0,
        width: box ? box.width : undefined,
        height: box ? box.height : undefined,
        touchAction: "none",
        ...style,
      }}
    >
      {children}
    </div>
  )
}

function BoardHandle({
  value,
  style,
  onPointerDown,
  ...rest
}: React.ComponentPropsWithoutRef<"button"> & { value: string }) {
  const ctx = React.useContext(BoardContext)
  return (
    <button
      type="button"
      tabIndex={-1}
      style={{ touchAction: "none", ...style }}
      {...rest}
      onPointerDown={(e) => {
        e.stopPropagation()
        onPointerDown?.(e)
        const [box, handle] = value.split(":")
        if (box && handle) {
          ctx?.startDrag(e, box, handle as ResizeHandle)
        }
      }}
    />
  )
}

function useFit(width: number) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [scale, setScale] = React.useState(1)
  React.useEffect(() => {
    const element = ref.current
    if (!element) {
      return
    }
    const update = () => {
      const next = element.getBoundingClientRect().width / width
      if (next > 0) setScale(next)
    }
    update()
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) {
        setScale(entry.contentRect.width / width)
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [width])
  return [ref, scale] as const
}

const corners: ResizeHandle[] = ["nw", "ne", "se", "sw"]

function Handles({ box }: { box: string }) {
  return corners.map((handle) => (
    <BoardHandle
      key={handle}
      value={`${box}:${handle}`}
      aria-hidden="true"
      className={cn(
        "absolute z-10 hidden size-2.5 border border-foreground bg-background group-focus-within/box:block group-hover/box:block group-data-dragging/box:block after:absolute after:-inset-2 pointer-coarse:after:-inset-4",
        handle === "nw" && "-start-[5px] -top-[5px] cursor-nwse-resize",
        handle === "ne" && "-end-[5px] -top-[5px] cursor-nesw-resize",
        handle === "se" && "-end-[5px] -bottom-[5px] cursor-nwse-resize",
        handle === "sw" && "-start-[5px] -bottom-[5px] cursor-nesw-resize"
      )}
    />
  ))
}

const shapes: Record<string, ResizeBox> = {
  frame: { x: 24, y: 24, width: 240, height: 168 },
  circle: { x: 300, y: 56, width: 136, height: 136 },
  text: { x: 120, y: 216, width: 280, height: 72 },
}
const layers = [
  { value: "frame", label: "Rectangle", icon: SquareIcon },
  { value: "circle", label: "Ellipse", icon: CircleIcon },
  { value: "text", label: "Text", icon: TypeIcon },
]
const fills = [
  { value: "white", label: "White", className: "bg-background" },
  { value: "gray", label: "Gray", className: "bg-foreground/15" },
  { value: "ink", label: "Ink", className: "bg-foreground" },
  {
    value: "hatch",
    label: "Hatch",
    className:
      "bg-[repeating-linear-gradient(-45deg,var(--foreground)_0_1px,transparent_1px_7px)] bg-background",
  },
]

const Shape = React.memo(function Shape({
  layer,
  selected,
  fill,
  opacity,
  onSelect,
}: {
  layer: (typeof layers)[number]
  selected: boolean
  fill: string
  opacity: number
  onSelect: (value: string) => void
}) {
  return (
    <BoardBox
      value={layer.value}
      aria-label={`${layer.value === "text" ? "Components, text" : layer.label}. Arrow keys move it.`}
      onFocus={() => onSelect(layer.value)}
      onPointerDown={() => onSelect(layer.value)}
      className={cn(
        "group/box cursor-move outline-none",
        selected &&
          "z-10 outline-1 outline-offset-0 outline-foreground [outline-style:dashed]",
        "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-blue"
      )}
      style={{ opacity: opacity / 100 }}
    >
      {layer.value === "text" ? (
        <span
          className={cn(
            "flex size-full items-center px-3 text-[40px] leading-none font-[450] tracking-[-0.05em]",
            fill === "ink" && "bg-foreground text-background",
            fill === "gray" && "bg-foreground/15",
            fill === "hatch" && fills[3]?.className
          )}
        >
          Bevelo.
        </span>
      ) : (
        <span
          data-round={layer.value === "circle" ? "" : undefined}
          className={cn(
            "block size-full border border-foreground",
            layer.value === "circle" && "rounded-full",
            fills.find((entry) => entry.value === fill)?.className
          )}
        />
      )}
      {selected && <Handles box={layer.value} />}
    </BoardBox>
  )
})

const CanvasLayers = React.memo(function CanvasLayers({
  selected,
  onSelect: setSelected,
}: {
  selected: string
  onSelect: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className={cn(label, "text-muted-foreground")}>Layers</span>
      <div
        role="group"
        aria-label="Layers"
        className={cn("flex flex-col bg-background", ink)}
      >
        {layers.map((layer) => (
          <Toggle
            key={layer.value}
            pressed={selected === layer.value}
            onChange={(on) => {
              if (on) setSelected(layer.value)
            }}
            ariaLabel={layer.label}
            render={(p) => (
              <button
                {...(p as Record<string, unknown>)}
                className={cn(
                  "flex h-8 w-full cursor-default items-center gap-2 px-2.5 text-[13px] select-none hover:bg-foreground/[0.06] data-[state=on]:bg-foreground data-[state=on]:text-background [&_svg]:size-3.5",
                  ring
                )}
              />
            )}
          >
            <layer.icon aria-hidden="true" />
            {layer.label}
          </Toggle>
        ))}
      </div>
    </div>
  )
})

const CanvasStyle = React.memo(function CanvasStyle({
  selected,
  fill,
  opacity,
  setFill,
  setOpacity,
}: {
  selected: string
  fill: Record<string, string>
  opacity: Record<string, number>
  setFill: React.Dispatch<React.SetStateAction<Record<string, string>>>
  setOpacity: React.Dispatch<React.SetStateAction<Record<string, number>>>
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <span className={cn(label, "text-muted-foreground")}>Fill</span>
        <div role="group" aria-label="Fill" className="flex gap-1.5">
          {fills.map((entry) => (
            <Toggle
              key={entry.value}
              pressed={fill[selected] === entry.value}
              onChange={(on) => {
                if (on) {
                  setFill((current) => ({ ...current, [selected]: entry.value }))
                }
              }}
              ariaLabel={entry.label}
              render={(p) => (
                <button
                  {...(p as Record<string, unknown>)}
                  className={cn(
                    "size-7 border border-foreground data-[state=on]:outline-2 data-[state=on]:outline-offset-2 data-[state=on]:outline-foreground",
                    entry.className,
                    ring
                  )}
                />
              )}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span
          className={cn(
            label,
            "flex justify-between text-muted-foreground tabular-nums"
          )}
        >
          Opacity <span>{opacity[selected]}%</span>
        </span>
        <Slider
          value={opacity[selected]}
          onChange={(value) =>
            setOpacity((current) => ({
              ...current,
              [selected]: value,
            }))
          }
          min={10}
          max={100}
        >
          <SliderControl className="flex h-5 items-center">
            <SliderTrack className="relative block h-px w-full bg-foreground/25">
              <SliderIndicator className="block h-0.5 -translate-y-[0.5px] bg-foreground" />
              <SliderThumb
                aria-label="Opacity"
                className={cn(
                  "block size-3.5 bg-background",
                  ink,
                  ring
                )}
              />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </div>
    </>
  )
})

function CanvasDemo() {
  const [ref, scale] = useFit(460)
  const [selected, setSelected] = React.useState("circle")
  const [fill, setFill] = React.useState<Record<string, string>>({
    frame: "hatch",
    circle: "ink",
    text: "white",
  })
  const [opacity, setOpacity] = React.useState<Record<string, number>>({
    frame: 100,
    circle: 100,
    text: 100,
  })
  const [boxes, setBoxes] = React.useState(shapes)
  return (
    <>
      <Title id="canvas" max={6.5} className="-ms-[0.05em]">
        Canvas.
      </Title>
      <Board
        boxes={boxes}
        onBoxesChange={setBoxes}
        defaultBoxes={shapes}
        width={460}
        height={312}
        scale={scale}
        step={4}
      >
        {({ boxes: live }) => {
          const box = live[selected]
          return (
            <div className="grid gap-4 @[40rem]:grid-cols-[1fr_11rem]">
              <div
                ref={ref}
                className={cn("relative bg-background", ink)}
                style={{ height: 312 * scale }}
              >
                <div
                  className="absolute start-0 top-0 h-[312px] w-[460px] origin-top-left rtl:origin-top-right"
                  style={{ transform: `scale(${scale})` }}
                >
                  {layers.map((layer) => (
                    <Shape
                      key={layer.value}
                      layer={layer}
                      selected={selected === layer.value}
                      fill={fill[layer.value] ?? "white"}
                      opacity={opacity[layer.value] ?? 100}
                      onSelect={setSelected}
                    />
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-4">
                <CanvasLayers selected={selected} onSelect={setSelected} />
                <div className="grid grid-cols-4 gap-px border border-foreground bg-foreground font-mono text-[11px] tabular-nums @[40rem]:grid-cols-2">
                  {(["x", "y", "width", "height"] as const).map((key) => (
                    <NumberInput
                      key={key}
                      value={box ? Math.round(box[key]) : 0}
                      min={key === "width" || key === "height" ? 40 : 0}
                      max={key === "x" || key === "width" ? 460 : 312}
                      onChange={(value) =>
                        value !== undefined &&
                        setBoxes((current) => {
                          const existing = current[selected]
                          if (!existing) return current
                          return {
                            ...current,
                            [selected]: { ...existing, [key]: value },
                          }
                        })
                      }
                      className="flex items-center gap-1 bg-background has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:-outline-offset-2 has-focus-visible:outline-blue"
                    >
                      <NumberInputScrubArea
                        pixelsPerStep={2}
                        className="flex h-full cursor-ew-resize items-center self-stretch ps-2 pe-1 text-muted-foreground uppercase select-none hover:text-foreground"
                      >
                        {key[0]}
                        <NumberInputScrubAreaCursor className="text-foreground">
                          <MoveHorizontalIcon
                            aria-hidden="true"
                            className="size-4"
                          />
                        </NumberInputScrubAreaCursor>
                      </NumberInputScrubArea>
                      <NumberInputControl
                        aria-label={key}
                        className="h-8 w-full min-w-0 bg-transparent pe-2 text-end outline-none focus-visible:bg-foreground/[0.06] pointer-coarse:text-base"
                      />
                    </NumberInput>
                  ))}
                </div>
                <CanvasStyle
                  selected={selected}
                  fill={fill}
                  opacity={opacity}
                  setFill={setFill}
                  setOpacity={setOpacity}
                />
              </div>
            </div>
          )
        }}
      </Board>
    </>
  )
}

type Clip = {
  id: string
  track: string
  start: number
  end: number
  title: string
}

const fps = 24
const length = 20 * fps

function timecode(frame: number) {
  const seconds = Math.floor(frame / fps)
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}:${String(Math.round(frame % fps)).padStart(2, "0")}`
}

const clips: Clip[] = [
  { id: "open", track: "v1", start: 0, end: 6 * fps, title: "Open" },
  { id: "street", track: "v1", start: 6 * fps, end: 13 * fps, title: "Street" },
  { id: "close", track: "v1", start: 14 * fps, end: 20 * fps, title: "Close" },
  {
    id: "title",
    track: "v2",
    start: 1 * fps,
    end: 5 * fps,
    title: "Title card",
  },
  {
    id: "lower",
    track: "v2",
    start: 9 * fps,
    end: 12 * fps,
    title: "Lower third",
  },
  { id: "score", track: "a1", start: 0, end: 16 * fps, title: "Score" },
  { id: "voice", track: "a2", start: 3 * fps, end: 11 * fps, title: "Voice" },
]
const tracks = [
  { value: "v2", label: "V2" },
  { value: "v1", label: "V1" },
  { value: "a1", label: "A1" },
  { value: "a2", label: "A2" },
]

function wave(id: string) {
  let seed = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return Array.from({ length: 48 }, () => {
    seed = (seed * 9301 + 49297) % 233280
    return 20 + (seed / 233280) * 70
  })
}

const ReelContext = React.createContext<{
  readonly clips: Clip[]
  readonly activeClip: string | null
  readonly trackWidthRef: React.MutableRefObject<Record<string, number>>
  readonly startClipDrag: (
    e: React.PointerEvent<HTMLDivElement>,
    clipId: string,
    mode: "move" | "start" | "end"
  ) => void
  readonly keyClip: (e: React.KeyboardEvent, clipId: string) => void
} | null>(null)

function TimelineDemo() {
  const [frame, setFrame] = React.useState(5 * fps)
  const [playing, setPlaying] = React.useState(false)
  const [hidden, setHidden] = React.useState<string[]>([])
  const [live, setLive] = React.useState<Clip[]>(clips)
  const [activeClip, setActiveClip] = React.useState<string | null>(null)
  const trackWidthRef = React.useRef<Record<string, number>>({})
  const dragRef = React.useRef<{
    id: string
    track: string
    mode: "move" | "start" | "end"
    startX: number
    originStart: number
    originEnd: number
    trackWidth: number
  } | null>(null)

  React.useEffect(() => {
    if (!playing) {
      return
    }
    let last = performance.now()
    let id = 0
    const loop = (now: number) => {
      setFrame((current) => (current + ((now - last) / 1000) * fps) % length)
      last = now
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [playing])

  React.useEffect(() => {
    const step = fps / 4
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const w = drag.trackWidth > 0 ? drag.trackWidth : 400
      const dFrames = ((e.clientX - drag.startX) / w) * length
      const dur = drag.originEnd - drag.originStart
      setLive((current) => {
        const siblings = current.filter(
          (c) => c.track === drag.track && c.id !== drag.id
        )
        let lo = 0
        let hi = length
        for (const sib of siblings) {
          if (sib.end <= drag.originStart) lo = Math.max(lo, sib.end)
          if (sib.start >= drag.originEnd) hi = Math.min(hi, sib.start)
        }
        return current.map((clip) => {
          if (clip.id !== drag.id) return clip
          if (drag.mode === "move") {
            const start = clamp(
              snapTo(drag.originStart + dFrames, step),
              lo,
              hi - dur
            )
            return { ...clip, start, end: start + dur }
          }
          if (drag.mode === "start") {
            const start = clamp(
              snapTo(drag.originStart + dFrames, step),
              lo,
              drag.originEnd - step
            )
            return { ...clip, start }
          }
          const end = clamp(
            snapTo(drag.originEnd + dFrames, step),
            drag.originStart + step,
            hi
          )
          return { ...clip, end }
        })
      })
    }
    const onUp = () => {
      if (!dragRef.current) return
      dragRef.current = null
      setActiveClip(null)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
    }
  }, [])

  const startClipDrag = React.useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      clipId: string,
      mode: "move" | "start" | "end"
    ) => {
      const target = live.find((c) => c.id === clipId)
      if (!target) return
      e.preventDefault()
      dragRef.current = {
        id: clipId,
        track: target.track,
        mode,
        startX: e.clientX,
        originStart: target.start,
        originEnd: target.end,
        trackWidth: trackWidthRef.current[target.track] ?? 400,
      }
      setActiveClip(clipId)
    },
    [live]
  )

  const keyClip = React.useCallback(
    (e: React.KeyboardEvent, clipId: string) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
      e.preventDefault()
      const step = e.shiftKey ? fps : fps / 4
      const dir = e.key === "ArrowRight" ? 1 : -1
      setLive((current) => {
        const target = current.find((c) => c.id === clipId)
        if (!target) return current
        const siblings = current.filter(
          (c) => c.track === target.track && c.id !== clipId
        )
        let lo = 0
        let hi = length
        for (const sib of siblings) {
          if (sib.end <= target.start) lo = Math.max(lo, sib.end)
          if (sib.start >= target.end) hi = Math.min(hi, sib.start)
        }
        const dur = target.end - target.start
        const start = clamp(target.start + dir * step, lo, hi - dur)
        return current.map((c) =>
          c.id === clipId ? { ...c, start, end: start + dur } : c
        )
      })
    },
    []
  )

  const at = (track: string) =>
    hidden.includes(track)
      ? undefined
      : live.find(
          (clip) =>
            clip.track === track &&
            clip.start <= frame &&
            frame < clip.end
        )
  const shot = at("v1")
  const overlay = at("v2")

  return (
    <ReelContext.Provider
      value={{ clips: live, activeClip, trackWidthRef, startClipDrag, keyClip }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-4">
        <Title id="timeline" max={6.5} className="-ms-[0.05em]">
          Timeline.
        </Title>
        <Numeral className="text-[length:clamp(2rem,6cqi,3.5rem)]">
          {timecode(frame)}
        </Numeral>
      </div>
      <div className="flex flex-col gap-4">
        <div
          className={cn(
            "relative flex aspect-video items-center justify-center overflow-hidden @[36rem]:aspect-[2.4/1]",
            ink,
            shot ? "bg-foreground text-background" : "bg-background"
          )}
        >
          {shot ? (
            <span className="text-[length:clamp(2rem,8cqi,4.5rem)] font-[450] tracking-[-0.05em]">
              {shot.title}.
            </span>
          ) : (
            <span className={cn(label, "text-muted-foreground")}>
              No signal
            </span>
          )}
          {overlay && (
            <span className="absolute start-3 bottom-3 border border-current px-2 py-1 font-mono text-[10px] tracking-[0.06em] uppercase">
              {overlay.title}
            </span>
          )}
          <span className="absolute end-3 top-3 font-mono text-[10px] tabular-nums opacity-70">
            {timecode(frame)}
          </span>
          <span className="pointer-events-none absolute inset-3 border border-current opacity-20" />
        </div>
        <div className={cn("flex min-w-0 flex-col bg-background", ink)}>
          <div className="flex items-center gap-1.5 border-b border-foreground p-2">
            <button
              type="button"
              aria-label="Back to start"
              onClick={() => setFrame(0)}
              className={press}
            >
              <SkipBackIcon aria-hidden="true" />
            </button>
            <Toggle
              ariaLabel={playing ? "Pause" : "Play"}
              pressed={playing}
              onChange={setPlaying}
              render={(p) => (
                <button
                  {...(p as Record<string, unknown>)}
                  className={press}
                />
              )}
            >
              {playing ? (
                <PauseIcon aria-hidden="true" />
              ) : (
                <PlayIcon aria-hidden="true" />
              )}
            </Toggle>
            <span
              className={cn(
                label,
                "ms-auto text-muted-foreground tabular-nums"
              )}
            >
              {live.length} clips · 24 fps
            </span>
          </div>
          <div className="grid grid-cols-[2.75rem_minmax(0,1fr)]">
            <div className="border-e border-foreground/20" />
            <Slider
              value={Math.round(frame)}
              onChange={(value) => setFrame(value)}
              min={0}
              max={length - 1}
              step={1}
              className="relative"
            >
              <SliderControl className="relative flex h-8 items-end border-b border-foreground/20">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 flex h-full justify-between font-mono text-[9px] text-muted-foreground"
                >
                  {Array.from({ length: 11 }, (_, index) => (
                    <span
                      key={index}
                      className="flex w-0 flex-col items-center justify-end gap-0.5"
                    >
                      {index % 2 === 0 && index < 10 && (
                        <span>{index * 2}s</span>
                      )}
                      <span
                        className={cn(
                          "w-px bg-foreground/40",
                          index % 2 ? "h-1.5" : "h-2.5"
                        )}
                      />
                    </span>
                  ))}
                </div>
                <SliderTrack className="relative block h-full w-full">
                  <SliderThumb
                    aria-label="Playhead"
                    className={cn(
                      "top-auto! bottom-0 h-3 w-2.5 translate-y-0! cursor-ew-resize bg-foreground [clip-path:polygon(0_0,100%_0,100%_60%,50%_100%,0_60%)]",
                      ring
                    )}
                  />
                </SliderTrack>
              </SliderControl>
            </Slider>
          </div>
          <div className="relative">
            {tracks.map((track) => (
              <div
                key={track.value}
                className="grid grid-cols-[2.75rem_minmax(0,1fr)] border-b border-foreground/15 last:border-b-0"
              >
                <Toggle
                  ariaLabel={`Hide ${track.label}`}
                  pressed={hidden.includes(track.value)}
                  onChange={(pressed) =>
                    setHidden((current) =>
                      pressed
                        ? [...current, track.value]
                        : current.filter((value) => value !== track.value)
                    )
                  }
                  render={(p) => (
                    <button
                      {...(p as Record<string, unknown>)}
                      className={cn(
                        "flex items-center justify-center border-e border-foreground/20 font-mono text-[10px] select-none hover:bg-foreground/[0.06] data-[state=on]:text-muted-foreground data-[state=on]:line-through",
                        ring
                      )}
                    />
                  )}
                >
                  {track.label}
                </Toggle>
                <div
                  role="group"
                  aria-label={track.label}
                  ref={(el) => {
                    if (el) {
                      trackWidthRef.current[track.value] =
                        el.getBoundingClientRect().width
                    }
                  }}
                  style={{ position: "relative", touchAction: "none", userSelect: "none" }}
                  className="h-12 @[44rem]:h-16"
                >
                  {live
                    .filter((clip) => clip.track === track.value)
                    .map((clip) => {
                      const leftPct = (clip.start / length) * 100
                      const widthPct = ((clip.end - clip.start) / length) * 100
                      return (
                        <div
                          key={clip.id}
                          tabIndex={0}
                          aria-label={`${clip.title}, ${timecode(clip.start)} to ${timecode(clip.end)}`}
                          data-dragging={activeClip === clip.id ? "" : undefined}
                          onKeyDown={(e) => keyClip(e, clip.id)}
                          onPointerDown={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect()
                            const trackEl = e.currentTarget.parentElement
                            if (trackEl) {
                              trackWidthRef.current[track.value] =
                                trackEl.getBoundingClientRect().width
                            }
                            const mode =
                              e.clientX - rect.left < 8
                                ? "start"
                                : rect.right - e.clientX < 8
                                  ? "end"
                                  : "move"
                            startClipDrag(e, clip.id, mode)
                          }}
                          style={{
                            position: "absolute",
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                          }}
                          className={cn(
                            "inset-y-1 flex cursor-grab items-center overflow-hidden border border-foreground px-1.5 font-mono text-[10px] whitespace-nowrap outline-none select-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-blue data-dragging:cursor-grabbing",
                            track.value.startsWith("v")
                              ? "bg-foreground text-background"
                              : "bg-background",
                            hidden.includes(track.value) && "opacity-40"
                          )}
                        >
                          {track.value.startsWith("a") && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 inset-y-1 flex items-center gap-px opacity-30"
                            >
                              {wave(clip.id).map((height, index) => (
                                <span
                                  key={index}
                                  className="flex-1 bg-foreground"
                                  style={{ height: `${height}%` }}
                                />
                              ))}
                            </span>
                          )}
                          <span
                            className="relative min-w-0 truncate bg-inherit px-0.5"
                            title={clip.title}
                          >
                            {clip.title}
                          </span>
                        </div>
                      )
                    })}
                </div>
              </div>
            ))}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px bg-foreground"
              style={{
                insetInlineStart: `calc(2.75rem + (100% - 2.75rem) * ${frame / (length - 1)})`,
              }}
            />
          </div>
        </div>
      </div>
    </ReelContext.Provider>
  )
}

export { Board, BoardBox, BoardHandle, CanvasDemo, TimelineDemo, useFit }

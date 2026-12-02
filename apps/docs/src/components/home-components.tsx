// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "@bevelo/react/calendar"
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatch,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "@bevelo/react/color-picker"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@bevelo/react/command"
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
} from "@bevelo/react/number-input"
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@bevelo/react/accordion"
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSeparator,
  OTPInputSlot,
} from "@bevelo/react/otp-input"
import { Rating, RatingItem } from "@bevelo/react/rating"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@bevelo/react/segmented-control"
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@bevelo/react/slider"
import {
  Resizable,
  ResizableHandle,
  ResizablePanel,
} from "@bevelo/react/resizable"
import { Label } from "@bevelo/react/label"
import { Switch } from "@bevelo/react/switch"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@bevelo/react/tabs"
import { Toggle } from "@bevelo/react/toggle"
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
} from "@bevelo/react/tree"
import { formatColor, parseColor } from "@bevelo/core/foundation/color"
function todayDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number)
  const date = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days))
  return date.toISOString().slice(0, 10)
}
import { cn } from "cn"
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CodeIcon,
  CpuIcon,
  ItalicIcon,
  UnderlineIcon,
  FileIcon,
  FolderIcon,
  MinusIcon,
  PlusIcon,
  MoveHorizontalIcon,
  XIcon,
} from "lucide-react"
import * as React from "react"
import { hatch } from "./home-patterns"
import { slug } from "./home-posters"

const ink = "border border-foreground"
const ring =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-offset-2 has-focus-visible:outline-blue"
const control = cn("h-8 bg-background text-sm transition-colors", ink, ring)
const button = cn(
  control,
  "inline-flex shrink-0 cursor-default items-center justify-center gap-1.5 px-3 font-medium select-none hover:bg-foreground/[0.06] [&_svg]:size-4"
)
const icon = cn(button, "size-8 px-0")
const label = "font-mono text-[11px] tracking-[0.06em] uppercase"
const description = "text-[13px] text-muted-foreground"

function Measure({
  full = false,
  side = "top",
  shadow = false,
  className,
  children,
}: {
  full?: boolean
  side?: "top" | "bottom"
  shadow?: boolean
  className?: string
  children: React.ReactNode
}) {
  const box = React.useRef<HTMLDivElement>(null)
  const [width, setWidth] = React.useState<number | null>(null)
  React.useEffect(() => {
    const element = box.current
    if (!element) {
      return
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.borderBoxSize[0]) {
        setWidth(Math.round(entry.borderBoxSize[0].inlineSize))
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const rule = (
    <div
      aria-hidden="true"
      className="flex h-2 items-center text-[color-mix(in_oklab,var(--foreground)_35%,var(--background))] dark:text-[color-mix(in_oklab,var(--foreground)_45%,var(--background))]"
    >
      <span className="h-full w-px bg-current" />
      <span className="h-px flex-1 bg-current" />
      <span className="min-w-8 px-2 text-center font-mono text-[9px] leading-none text-muted-foreground tabular-nums">
        {width ?? ""}
      </span>
      <span className="h-px flex-1 bg-current" />
      <span className="h-full w-px bg-current" />
    </div>
  )
  return (
    <div
      className={cn(
        "flex flex-col gap-[3cqi]",
        full ? "w-full" : "w-fit max-w-full",
        className
      )}
    >
      {side === "top" && rule}
      <div ref={box} className="relative isolate">
        {shadow && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 translate-[2.5cqi]"
            style={hatch}
          />
        )}
        {children}
      </div>
      {side === "bottom" && rule}
    </div>
  )
}

// The homepage is built ahead of time, so the range starts from the day it was
// built, which the server and the browser agree on, rather than from today.
const buildDay = (typeof process !== "undefined" && process.env?.BUILD_DAY) || todayDate()
const rangeStart = addDays(buildDay, 3)
const range: [string, string] = [rangeStart, addDays(rangeStart, 4)]

function CalendarDemo() {
  return (
    <Measure shadow>
      <Calendar
        mode="range"
        fixedWeeks
        today={buildDay}
        defaultValue={range}
        className={cn("bg-background p-3", ink)}
      >
        <div className="mb-3 flex items-center justify-between">
          <CalendarPrevious className={icon}>
            <ChevronLeftIcon aria-hidden="true" />
          </CalendarPrevious>
          <CalendarHeading className={label} />
          <CalendarNext className={icon}>
            <ChevronRightIcon aria-hidden="true" />
          </CalendarNext>
        </div>
        <CalendarGrid className="border-collapse">
          <CalendarWeekdays>
            {(index) => (
              <CalendarWeekday
                index={index}
                className="pb-2 font-mono text-[10px] font-normal text-muted-foreground uppercase"
              />
            )}
          </CalendarWeekdays>
          <CalendarWeeks>
            {(cell) => (
              <CalendarDay
                value={cell.date}
                className={cn(
                  "size-[clamp(2rem,9.2cqi,3.25rem)] text-center text-[length:clamp(0.8125rem,3.5cqi,1.125rem)] tabular-nums transition-colors hover:bg-foreground/[0.06] data-outside:text-muted-foreground data-today:underline data-today:underline-offset-4",
                  "data-range-middle:bg-foreground/[0.08]",
                  "[&[data-selected]:not([data-range-middle])]:bg-foreground [&[data-selected]:not([data-range-middle])]:text-background",
                  ring
                )}
              />
            )}
          </CalendarWeeks>
        </CalendarGrid>
      </Calendar>
    </Measure>
  )
}

const commands = [
  { group: "Pages", value: "dashboard", label: "Dashboard" },
  { group: "Pages", value: "projects", label: "Projects" },
  { group: "Pages", value: "calendar", label: "Calendar" },
  { group: "Account", value: "profile", label: "Profile" },
  { group: "Account", value: "billing", label: "Billing" },
  { group: "Account", value: "settings", label: "Settings" },
]

function CommandDemo() {
  return (
    <Measure full side="bottom" shadow>
      <Command
        className={cn("flex h-[max(22rem,82cqi)] flex-col bg-background", ink)}
      >
        <div className="flex items-center gap-3 border-b border-foreground px-4 has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:-outline-offset-2 has-focus-visible:outline-blue">
          <span
            aria-hidden="true"
            className="font-mono text-sm text-muted-foreground"
          >
            &gt;
          </span>
          <CommandInput
            aria-label="Search commands"
            placeholder="Go to..."
            className="h-[max(2.75rem,12cqi)] w-full min-w-0 bg-transparent text-[length:clamp(1rem,4cqi,1.25rem)] tracking-[-0.01em] outline-none placeholder:text-muted-foreground"
          />
        </div>
        <CommandEmpty className="flex flex-1 items-center justify-center font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase empty:hidden">
          Nothing found
        </CommandEmpty>
        <CommandList className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {["Pages", "Account"].map((group) => (
            <CommandGroup key={group}>
              <CommandGroupLabel
                className={cn(
                  label,
                  "px-2.5 pt-3 pb-1.5 text-muted-foreground"
                )}
              >
                {group}
              </CommandGroupLabel>
              {commands
                .filter((command) => command.group === group)
                .map((command) => (
                  <CommandItem
                    key={command.value}
                    value={command.value}
                    className="flex h-[max(2rem,7.4cqi)] cursor-default items-center px-2.5 text-[length:clamp(0.875rem,3.4cqi,1rem)] outline-none select-none data-highlighted:bg-foreground data-highlighted:text-background"
                  >
                    {command.label}
                  </CommandItem>
                ))}
            </CommandGroup>
          ))}
        </CommandList>
        <div
          aria-hidden="true"
          className="flex h-9 items-center gap-4 border-t border-foreground px-4 font-mono text-[10px] tracking-[0.06em] text-muted-foreground uppercase"
        >
          <span>↑↓ Move</span>
          <span>↵ Open</span>
          <span className="ms-auto">{commands.length} commands</span>
        </div>
      </Command>
    </Measure>
  )
}

const slot = cn(
  "relative -ms-px flex aspect-[5/6] w-full min-w-0 flex-1 items-center justify-center bg-background text-center text-[length:max(1.5rem,9cqi)] tabular-nums first:ms-0 focus:z-10 focus:outline-2 focus:outline-offset-0 focus:outline-blue data-active:z-10 data-active:outline-2 data-active:outline-offset-0 data-active:outline-blue",
  ink,
  "[&[data-fake-caret]:empty]:after:h-4 [&[data-fake-caret]:empty]:after:w-px [&[data-fake-caret]:empty]:after:animate-caret-blink [&[data-fake-caret]:empty]:after:bg-foreground [&[data-fake-caret]:empty]:after:content-['']"
)

function OTPDemo() {
  const [value, setValue] = React.useState("482")
  return (
    <Measure full side="bottom">
      <OTPInput
        length={6}
        value={value}
        onChange={setValue}
        aria-label="Verification code"
        className="grid w-full grid-cols-[1fr_2rem_1fr] items-center"
      >
        <OTPInputGroup className="flex">
          {[0, 1, 2].map((index) => (
            <OTPInputSlot key={index} index={index} className={slot} />
          ))}
        </OTPInputGroup>
        <OTPInputSeparator className="flex justify-center text-muted-foreground">
          <MinusIcon aria-hidden="true" className="size-3" />
        </OTPInputSeparator>
        <OTPInputGroup className="flex">
          {[3, 4, 5].map((index) => (
            <OTPInputSlot key={index} index={index} className={slot} />
          ))}
        </OTPInputGroup>
      </OTPInput>
    </Measure>
  )
}

const step =
  "flex h-full w-[22%] shrink-0 items-center justify-center hover:bg-foreground/[0.06] disabled:text-muted-foreground/50 [&_svg]:size-[max(1rem,4cqi)]"

function Star() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-[11cqi] fill-current"
    >
      <polygon points="12 1.4 14.58 9.35 22.94 9.35 16.18 14.26 18.76 22.2 12 17.29 5.24 22.2 7.82 14.26 1.06 9.35 9.42 9.35" />
    </svg>
  )
}

function RatingDemo() {
  const [value, setValue] = React.useState<number>(4)
  return (
    <Measure>
      <Rating
        aria-label="Your stay"
        value={value}
        onChange={setValue}
        className="flex justify-between gap-[2.5cqi]"
      >
        {[1, 2, 3, 4, 5].map((star) => (
          <RatingItem
            key={star}
            value={star}
            className="group/star relative inline-flex cursor-default text-foreground/15 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue"
          >
            <Star />
            <span className="pointer-events-none absolute inset-y-0 start-0 w-0 overflow-hidden text-foreground group-data-[state=filled]/star:w-full group-data-[state=half]/star:w-1/2 group-data-highlighted/star:text-foreground/60">
              <Star />
            </span>
          </RatingItem>
        ))}
      </Rating>
    </Measure>
  )
}

function NumberInputDemo() {
  return (
    <Measure full side="bottom">
      <NumberInput defaultValue={2} min={1} max={100}>
        <NumberInputScrubArea
          pixelsPerStep={16}
          className="mb-3 flex cursor-ew-resize flex-col gap-1.5 font-mono text-[10px] text-muted-foreground select-none hover:text-foreground"
        >
          <span className="flex items-center justify-between tracking-[0.06em] uppercase">
            Guests
            <span>Drag to scrub ↔</span>
          </span>
          <span
            aria-hidden="true"
            className="flex h-2.5 items-end justify-between"
          >
            {Array.from({ length: 29 }, (_, index) => (
              <span
                key={index}
                className={cn(
                  "w-px bg-current",
                  index % 4 === 0 ? "h-full" : "h-1.5"
                )}
              />
            ))}
          </span>
          <NumberInputScrubAreaCursor className="text-foreground">
            <MoveHorizontalIcon aria-hidden="true" className="size-4" />
          </NumberInputScrubAreaCursor>
        </NumberInputScrubArea>
        <NumberInputGroup
          className={cn(
            "flex h-[max(4.5rem,17cqi)] w-full items-center bg-background",
            ink,
            "has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-offset-2 has-focus-visible:outline-blue"
          )}
        >
          <NumberInputDecrement
            aria-label="Fewer guests"
            className={cn(step, "border-e border-foreground")}
          >
            <MinusIcon aria-hidden="true" />
          </NumberInputDecrement>
          <NumberInputControl
            aria-label="Guests"
            className="w-full min-w-0 flex-1 bg-transparent text-center text-[length:max(2.5rem,11cqi)] tracking-tight tabular-nums outline-none"
          />
          <NumberInputIncrement
            aria-label="More guests"
            className={cn(step, "border-s border-foreground")}
          >
            <PlusIcon aria-hidden="true" />
          </NumberInputIncrement>
        </NumberInputGroup>
      </NumberInput>
    </Measure>
  )
}

const switches = [
  {
    title: "Weekly digest",
    body: "A summary of your week, every Monday.",
    on: true,
  },
  { title: "Mentions", body: "Only when someone mentions you.", on: false },
  {
    title: "Product news",
    body: "New features, a few times a year.",
    on: true,
  },
]

function SwitchDemo() {
  return (
    <Measure full>
      <div
        className={cn(
          "flex flex-col divide-y divide-foreground/15 bg-background",
          ink
        )}
      >
        {switches.map((setting) => (
          <div
            key={setting.title}
            className="flex items-center justify-between gap-4 p-4"
          >
            <div className="flex flex-col gap-1">
              <Label
                for={`setting-${slug(setting.title)}`}
                label={setting.title}
                className={cn(label, "cursor-default")}
              />
              <span
                id={`setting-${slug(setting.title)}-description`}
                className={description}
              >
                {setting.body}
              </span>
            </div>
            <Switch
              id={`setting-${slug(setting.title)}`}
              aria-describedby={`setting-${slug(setting.title)}-description`}
              defaultChecked={setting.on}
              indicator={
                <span className="block size-3 bg-foreground transition-transform group-data-[state=on]/switch:translate-x-4 group-data-[state=on]/switch:bg-background rtl:group-data-[state=on]/switch:-translate-x-4" />
              }
              className={cn(
                "group/switch inline-flex h-5 w-9 shrink-0 items-center bg-background p-[3px] transition-colors data-[state=on]:bg-foreground",
                ink,
                ring
              )}
            />
          </div>
        ))}
      </div>
    </Measure>
  )
}

function SliderDemo() {
  const [value, setValue] = React.useState(20)
  const frame = React.useRef<HTMLDivElement>(null)
  const note = React.useRef<HTMLSpanElement>(null)
  const [path, setPath] = React.useState("")

  React.useLayoutEffect(() => {
    const element = frame.current
    const marker = note.current
    if (!element || !marker) {
      return
    }
    const draw = () => {
      const thumb = element.querySelector("[data-slot=slider-thumb]")
      if (!thumb) {
        return
      }
      const origin = element.getBoundingClientRect()
      const end = thumb.getBoundingClientRect()
      const box = marker.getBoundingClientRect()
      const rtl = getComputedStyle(element).direction === "rtl"
      const x = end.left + end.width / 2 - origin.left
      const y = end.top - origin.top
      const boxX = (rtl ? box.right : box.left) - origin.left
      const boxY = box.top + box.height / 2 - origin.top
      const elbow = boxX + (rtl ? 1 : -1) * Math.max(16, box.height * 2.4)
      setPath(`M ${x} ${y} L ${elbow} ${boxY} L ${boxX} ${boxY}`)
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    return () => observer.disconnect()
  }, [value])

  return (
    <div ref={frame} className="relative flex w-full flex-col gap-[16cqi]">
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible text-foreground"
      >
        {path && (
          <path d={path} fill="none" stroke="currentColor" strokeWidth={1} />
        )}
      </svg>
      <div className="flex items-start gap-2 ps-[42%]">
        <span
          ref={note}
          aria-hidden="true"
          className="flex size-4 shrink-0 items-center justify-center border border-foreground font-mono text-[9px] leading-none"
        >
          1
        </span>
        <p className="font-mono text-[9px] leading-[1.55] tracking-[0.08em] text-muted-foreground uppercase @[26rem]:text-[10px] @[36rem]:text-[11px]">
          <span className="block">Set the volume</span>
          <span className="block">Drag or tap the track</span>
        </p>
      </div>
      <Measure full shadow>
        <Slider
          value={value}
          onChange={setValue}
          className={cn("flex flex-col gap-4 bg-background p-4", ink)}
        >
          <div className="flex items-center justify-between">
            <span aria-hidden="true" className={label}>
              Volume
            </span>
            <SliderValue className="font-mono text-[11px] text-muted-foreground tabular-nums" />
          </div>
          <SliderControl className="flex h-6 items-center">
            <SliderTrack className="relative block h-px w-full bg-foreground/25">
              <SliderIndicator className="block h-0.5 -translate-y-[0.5px] bg-foreground" />
              <SliderThumb
                aria-label="Volume"
                className={cn(
                  "absolute block size-4 -translate-1/2 bg-background data-dragging:bg-foreground rtl:translate-x-1/2",
                  ink,
                  ring
                )}
              />
            </SliderTrack>
          </SliderControl>
          <div
            aria-hidden="true"
            className="flex justify-between font-mono text-[10px] text-muted-foreground"
          >
            {[0, 25, 50, 75, 100].map((mark) => (
              <span
                key={mark}
                className="flex w-0 flex-col items-center gap-1 first:items-start last:items-end"
              >
                <span className="h-1.5 w-px bg-foreground/30" />
                {mark}
              </span>
            ))}
          </div>
        </Slider>
      </Measure>
    </div>
  )
}

function SegmentedDemo() {
  return (
    <Measure full>
      <SegmentedControl
        aria-label="View"
        defaultValue="list"
        className={cn("relative flex w-full bg-background", ink)}
      >
        <SegmentedControlIndicator className="absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) bg-foreground transition-[left,width] duration-200" />
        {["List", "Grid", "Board"].map((view) => (
          <SegmentedControlItem
            key={view}
            value={view.toLowerCase()}
            className={cn(
              "relative h-[max(3.5rem,14.5cqi)] min-w-0 flex-1 px-2 text-[length:max(1.125rem,4.6cqi)] font-medium text-muted-foreground transition-colors data-checked:text-background",
              ring
            )}
          >
            {view}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </Measure>
  )
}

const presets = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#0ea5e9",
  "#6366f1",
  "#a855f7",
  "#ec4899",
]
const thumb = cn(
  "absolute size-3.5 border-2 border-white bg-(--color-picker-color) shadow-[0_0_0_1px_rgb(0_0_0/0.5)]",
  ring
)

const formats = [
  { value: "hex", label: "HEX" },
  { value: "rgb", label: "RGB" },
  { value: "hsl", label: "HSL" },
  { value: "oklch", label: "OKLCH" },
] as const

function ColorDemo() {
  const [format, setFormat] =
    React.useState<(typeof formats)[number]["value"]>("hex")
  const [value, setValue] = React.useState("#6366f1")
  return (
    <Measure side="bottom">
      <ColorPicker
        aria-label="Brand color"
        value={value}
        onChange={setValue}
        format={format}
        className={cn(
          "flex w-[max(15rem,64cqi)] max-w-full flex-col gap-3 bg-background p-3 [&_[data-slot=color-picker-area]]:grayscale [&_[data-slot=color-picker-area-canvas]]:grayscale [&_[data-slot=color-picker-area-thumb]]:grayscale [&_[data-slot=color-picker-slider]]:grayscale [&_[data-slot=color-picker-swatch-item]]:grayscale [&_[data-slot=color-picker-swatch]]:grayscale",
          ink
        )}
      >
        <ColorPickerArea className="relative h-[max(7rem,35cqi)] cursor-crosshair border border-foreground [background:var(--color-area-background)]">
          <ColorPickerAreaCanvas className="absolute inset-0 size-full" />
          <ColorPickerAreaThumb className={cn(thumb, "-translate-1/2")} />
        </ColorPickerArea>
        <div className="flex items-center gap-3">
          <ColorPickerSlider
            channel="hue"
            className="relative h-3 flex-1 border border-foreground [background:var(--color-slider-background)]"
          >
            <ColorPickerSliderThumb
              className={cn(
                thumb,
                "top-1/2 translate-x-[calc(var(--color-slider-thumb-position)*-1)] -translate-y-1/2"
              )}
            />
          </ColorPickerSlider>
          <ColorPickerSwatch className="size-7 shrink-0 border border-foreground bg-(--color-picker-color)" />
        </div>
        <SegmentedControl
          aria-label="Format"
          value={format}
          onChange={(next) => {
            const color = parseColor(value)
            setFormat(next as typeof format)
            if (color) {
              setValue(formatColor(color, next as typeof format))
            }
          }}
          className={cn("relative flex w-full bg-background", ink)}
        >
          <SegmentedControlIndicator className="absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) bg-foreground transition-[left,width] duration-200" />
          {formats.map((entry) => (
            <SegmentedControlItem
              key={entry.value}
              value={entry.value}
              className={cn(
                "relative h-8 flex-1 font-mono text-[11px] tracking-[0.06em] text-muted-foreground transition-colors data-checked:text-background",
                ring
              )}
            >
              {entry.label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <div className="flex gap-2">
          <ColorPickerInput
            aria-label="Color"
            className={cn(
              control,
              "min-w-0 flex-1 px-2.5 font-mono text-[12px] pointer-coarse:text-base"
            )}
          />
        </div>
        <ColorPickerSwatches
          aria-label="Presets"
          className="grid grid-cols-8 gap-1.5"
        >
          {presets.map((preset) => (
            <ColorPickerSwatchItem
              key={preset}
              value={preset}
              className="aspect-square bg-(--color-picker-color) outline-offset-2 data-selected:outline-2 data-selected:outline-foreground data-selected:focus-visible:outline-blue focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-blue"
            />
          ))}
        </ColorPickerSwatches>
      </ColorPicker>
    </Measure>
  )
}

type Node = { value: string; label: string; children?: Node[] }

const files: Node[] = [
  {
    value: "app",
    label: "app",
    children: [
      { value: "app/layout.tsx", label: "layout.tsx" },
      { value: "app/page.tsx", label: "page.tsx" },
    ],
  },
  {
    value: "components",
    label: "components",
    children: [
      { value: "components/calendar.tsx", label: "calendar.tsx" },
      { value: "components/command.tsx", label: "command.tsx" },
    ],
  },
  { value: "package.json", label: "package.json" },
  { value: "README.md", label: "README.md" },
]

function Files({ items }: { items: Node[] }) {
  return items.map((node) => (
    <TreeItem
      key={node.value}
      value={node.value}
      className="group/item outline-none"
    >
      <TreeItemLabel className="flex h-[max(2rem,7.4cqi)] items-center gap-2 ps-[calc(0.5rem+(var(--tree-level,1)-1)*1rem)] pe-3 text-[length:clamp(0.875rem,3.4cqi,1rem)] whitespace-nowrap select-none [:focus-visible>&]:outline-2 [:focus-visible>&]:outline-solid [:focus-visible>&]:-outline-offset-2 [:focus-visible>&]:outline-blue hover:bg-foreground/[0.06] data-selected:bg-foreground data-selected:text-background [&>svg]:size-4 [&>svg]:shrink-0">
        {node.children ? (
          <TreeItemIndicator className="flex size-4 items-center justify-center transition-transform data-expanded:rotate-90 rtl:-scale-x-100">
            <ChevronRightIcon aria-hidden="true" className="size-3.5" />
          </TreeItemIndicator>
        ) : (
          <span className="size-4" />
        )}
        {node.children ? (
          <FolderIcon aria-hidden="true" />
        ) : (
          <FileIcon aria-hidden="true" />
        )}
        <span>{node.label}</span>
      </TreeItemLabel>
      {node.children && (
        <TreeGroup>
          <Files items={node.children} />
        </TreeGroup>
      )}
    </TreeItem>
  ))
}

function TreeDemo() {
  return (
    <Measure full side="bottom">
      <Tree
        aria-label="Files"
        defaultExpanded={["app", "components"]}
        defaultValue="app/page.tsx"
        className={cn("flex min-w-max flex-col bg-background p-1", ink)}
      >
        <Files items={files} />
      </Tree>
    </Measure>
  )
}

const periods = [
  {
    value: "week",
    label: "Week",
    total: "12.4k",
    change: "+8%",
    bars: [32, 48, 40, 64, 52, 76, 94],
  },
  {
    value: "month",
    label: "Month",
    total: "51.9k",
    change: "+12%",
    bars: [40, 36, 52, 48, 60, 56, 72, 64, 70, 82, 76, 88],
  },
  {
    value: "year",
    label: "Year",
    total: "604k",
    change: "+31%",
    bars: [20, 28, 26, 38, 44, 40, 52, 58, 64, 70, 80, 92],
  },
]
const tab = cn(
  "h-[max(2.25rem,9cqi)] min-w-0 flex-1 px-2 text-[length:clamp(0.8125rem,3.2cqi,1rem)] font-medium text-muted-foreground transition-colors select-none hover:text-foreground data-selected:bg-foreground data-selected:text-background",
  ring
)

function TabsDemo() {
  return (
    <Measure full side="bottom">
      <Tabs
        defaultValue="week"
        className={cn("flex flex-col bg-background", ink)}
      >
        <div className="border-b border-foreground p-3">
          <TabsList className={cn("flex divide-x divide-foreground", ink)}>
            {periods.map((period) => (
              <TabsTab key={period.value} value={period.value} className={tab}>
                {period.label}
              </TabsTab>
            ))}
          </TabsList>
        </div>
        {periods.map((period) => (
          <TabsPanel
            key={period.value}
            value={period.value}
            className="flex flex-col gap-4 p-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-blue"
          >
            <div>
              <p className={cn(label, "text-muted-foreground")}>Visitors</p>
              <p className="mt-1 flex items-baseline gap-2 text-3xl font-medium tracking-tight tabular-nums">
                {period.total}
                <span className="font-mono text-[11px] font-normal tracking-normal text-muted-foreground">
                  {period.change}
                </span>
              </p>
            </div>
            <div
              aria-hidden="true"
              className="flex h-[max(8rem,30cqi)] items-end gap-[1.6cqi]"
            >
              {period.bars.map((height, index) => (
                <div
                  key={index}
                  className="flex-1 border border-foreground bg-background transition-colors last:bg-foreground hover:bg-foreground/20"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
          </TabsPanel>
        ))}
      </Tabs>
    </Measure>
  )
}

type MentionEntry = {
  id: string
  type: "file" | "skill"
  value: string
  label: string
}

type TriggerOption = {
  value: string
  label: string
  keywords?: readonly string[]
  arguments?: readonly {
    name: string
    hint: string
    items: readonly string[]
  }[]
}

const mentions: TriggerOption[] = [
  { value: "app/page.tsx", label: "page.tsx", keywords: ["app"] },
  { value: "app/layout.tsx", label: "layout.tsx", keywords: ["app"] },
  { value: "components/calendar.tsx", label: "calendar.tsx", keywords: ["components"] },
  { value: "README.md", label: "README.md" },
  { value: "package.json", label: "package.json" },
]

const skills: TriggerOption[] = [
  {
    value: "model",
    label: "model",
    arguments: [
      { name: "model", hint: "<model>", items: ["opus", "sonnet", "haiku"] },
      { name: "effort", hint: "<effort>", items: ["low", "medium", "high"] },
    ],
  },
  { value: "review", label: "review" },
  { value: "test", label: "test" },
  { value: "explain", label: "explain" },
]

const tokenChipClass =
  "inline-flex items-center gap-1 border border-foreground bg-background px-1.5 py-0.5 font-mono text-[13px] leading-tight [&_svg]:size-3.5"

function TokenInputDemo() {
  const [entries, setEntries] = React.useState<MentionEntry[]>([])
  const [text, setText] = React.useState("")
  const [argSkill, setArgSkill] = React.useState<{
    skill: TriggerOption
    argIndex: number
    chosen: string[]
  } | null>(null)
  const [activeIndex, setActiveIndex] = React.useState(0)
  const [dismissedAt, setDismissedAt] = React.useState<string | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const nextId = React.useRef(1)

  const triggerMatch = React.useMemo(() => {
    if (argSkill) return null
    const m = /(?:^|\s)([@/])([^\s]*)$/.exec(text)
    if (!m) return null
    return {
      char: m[1] as "@" | "/",
      query: m[2] ?? "",
      start: m.index + (m[0].startsWith(" ") ? 1 : 0),
    }
  }, [text, argSkill])

  const triggerKey = triggerMatch ? `${triggerMatch.start}:${triggerMatch.char}` : null
  const isDismissed = triggerKey !== null && dismissedAt === triggerKey

  const options: { value: string; label: string; raw?: TriggerOption }[] = React.useMemo(() => {
    if (argSkill) {
      const arg = argSkill.skill.arguments?.[argSkill.argIndex]
      if (!arg) return []
      const q = text.trim().toLowerCase()
      return arg.items
        .filter((item) => !q || item.toLowerCase().includes(q))
        .map((item) => ({ value: item, label: item }))
    }
    if (!triggerMatch || isDismissed) return []
    const pool = triggerMatch.char === "@" ? mentions : skills
    const q = triggerMatch.query.toLowerCase()
    return pool
      .filter(
        (entry) =>
          !q ||
          entry.label.toLowerCase().includes(q) ||
          entry.value.toLowerCase().includes(q) ||
          Boolean(entry.keywords?.some((k) => k.toLowerCase().includes(q))),
      )
      .map((entry) => ({ value: entry.value, label: entry.label, raw: entry }))
  }, [argSkill, text, triggerMatch, isDismissed])

  const menuOpen = Boolean(argSkill || (triggerMatch && !isDismissed))

  React.useEffect(() => {
    setActiveIndex(0)
  }, [triggerKey, argSkill?.argIndex, options.length])

  const pickOption = (option: { value: string; label: string; raw?: TriggerOption }) => {
    if (argSkill) {
      const args = argSkill.skill.arguments ?? []
      const chosen = [...argSkill.chosen, option.value]
      if (argSkill.argIndex + 1 < args.length) {
        setArgSkill({ skill: argSkill.skill, argIndex: argSkill.argIndex + 1, chosen })
        setText("")
      } else {
        setEntries((prev) => [
          ...prev,
          {
            id: `t-${nextId.current++}`,
            type: "skill",
            value: argSkill.skill.value,
            label: `${argSkill.skill.label} ${chosen.join(" ")}`,
          },
        ])
        setArgSkill(null)
        setText("")
      }
      inputRef.current?.focus()
      return
    }
    if (!triggerMatch) return
    const raw = option.raw
    if (triggerMatch.char === "/" && raw?.arguments?.length) {
      setText(text.slice(0, triggerMatch.start))
      setArgSkill({ skill: raw, argIndex: 0, chosen: [] })
      inputRef.current?.focus()
      return
    }
    setEntries((prev) => [
      ...prev,
      {
        id: `t-${nextId.current++}`,
        type: triggerMatch.char === "@" ? "file" : "skill",
        value: option.value,
        label: option.label,
      },
    ])
    setText(text.slice(0, triggerMatch.start))
    setDismissedAt(null)
    inputRef.current?.focus()
  }

  const removeEntry = (id: string) => {
    setEntries((prev) => prev.filter((item) => item.id !== id))
    inputRef.current?.focus()
  }

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (menuOpen) {
      if (e.key === "ArrowDown" && options.length > 0) {
        e.preventDefault()
        setActiveIndex((i) => (i + 1) % options.length)
        return
      }
      if (e.key === "ArrowUp" && options.length > 0) {
        e.preventDefault()
        setActiveIndex((i) => (i - 1 + options.length) % options.length)
        return
      }
      if ((e.key === "Enter" || e.key === "Tab") && options.length > 0) {
        const chosen = options[activeIndex] ?? options[0]
        if (chosen) {
          e.preventDefault()
          pickOption(chosen)
          return
        }
      }
      if (e.key === "Escape") {
        e.preventDefault()
        if (argSkill) {
          setArgSkill(null)
        } else if (triggerKey) {
          setDismissedAt(triggerKey)
        }
        return
      }
    }
    if (e.key === "Backspace" && text === "") {
      if (argSkill) {
        e.preventDefault()
        setArgSkill(null)
        return
      }
      if (entries.length > 0) {
        e.preventDefault()
        setEntries((prev) => prev.slice(0, -1))
      }
    }
  }

  const currentArgHint = argSkill
    ? `/${argSkill.skill.label}${argSkill.chosen.length ? ` ${argSkill.chosen.join(" ")}` : ""} ${
        argSkill.skill.arguments?.[argSkill.argIndex]?.hint ?? ""
      }`
    : null

  return (
    <Measure full side="bottom">
      <div className="relative w-full" data-slot="token-input">
        <div
          onClick={() => inputRef.current?.focus()}
          className={cn(
            "relative flex min-h-[max(8rem,32cqi)] cursor-text flex-wrap content-start items-center gap-1.5 bg-background p-[max(1rem,4cqi)] text-[length:clamp(1rem,3.8cqi,1.25rem)] leading-[1.75] focus-within:outline-2 focus-within:outline-solid focus-within:outline-offset-2 focus-within:outline-blue",
            ink
          )}
        >
          {entries.map((entry) => (
            <span key={entry.id} data-part="input-token" className={tokenChipClass}>
              {entry.type === "skill" ? (
                entry.value === "model" ? (
                  <CpuIcon aria-hidden="true" />
                ) : (
                  <CodeIcon aria-hidden="true" />
                )
              ) : (
                <FileIcon aria-hidden="true" />
              )}
              <span>{entry.type === "skill" ? `/${entry.label}` : entry.label}</span>
              <button
                type="button"
                aria-label={`Remove ${entry.label}`}
                onClick={(e) => {
                  e.stopPropagation()
                  removeEntry(entry.id)
                }}
                className="inline-flex text-muted-foreground hover:text-foreground outline-none focus-visible:text-foreground"
              >
                <XIcon aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))}
          {currentArgHint && (
            <span className="font-mono text-[13px] text-muted-foreground">
              {currentArgHint}
            </span>
          )}
          <input
            ref={inputRef}
            type="text"
            aria-label="Prompt"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setDismissedAt(null)
            }}
            onKeyDown={onInputKeyDown}
            placeholder={
              entries.length === 0 && !argSkill
                ? "Type @ to pick a file, or / for a skill or model"
                : ""
            }
            className="min-w-[8rem] flex-1 bg-transparent font-sans text-[length:clamp(0.9375rem,3.4cqi,1.125rem)] outline-none placeholder:text-muted-foreground"
          />
        </div>
        {menuOpen && (
          <div
            role="listbox"
            aria-label={argSkill ? "Arguments" : "Suggestions"}
            className="absolute start-0 top-full z-20 mt-1 max-h-52 min-w-56 overflow-y-auto bg-background p-1 ring-1 ring-foreground outline-none"
          >
            {options.length === 0 ? (
              <div className={cn(label, "px-2 py-3 text-muted-foreground")}>
                No matches
              </div>
            ) : (
              options.map((option, idx) => (
                <div
                  key={option.value}
                  role="option"
                  aria-selected={idx === activeIndex}
                  data-highlighted={idx === activeIndex ? "" : undefined}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    pickOption(option)
                  }}
                  className="flex min-h-7 cursor-default items-center gap-2 px-2 py-1.5 font-mono text-[13px] outline-none select-none data-highlighted:bg-foreground data-highlighted:text-background"
                >
                  {option.label}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Measure>
  )
}

const faq = [
  {
    value: "shipping",
    label: "When will my order ship?",
    body: "Most orders leave within a day. Express takes two to three days.",
  },
  {
    value: "returns",
    label: "Can I send it back?",
    body: "Yes. Send back anything unused within 30 days for a full refund.",
  },
  {
    value: "support",
    label: "How do I reach you?",
    body: "Write to us by email or chat. We answer within a day.",
  },
]

function AccordionDemo() {
  return (
    <Measure full>
      <Accordion
        defaultValue={["shipping"]}
        collapsible={false}
        className={cn(
          "flex flex-col divide-y divide-foreground bg-background",
          ink
        )}
      >
        {faq.map((entry) => (
          <AccordionItem key={entry.value} value={entry.value}>
            <AccordionHeader>
              <AccordionTrigger
                className={cn(
                  "flex h-[max(2.75rem,10.5cqi)] w-full items-center justify-between gap-4 px-4 text-start text-[length:clamp(0.875rem,3.4cqi,1rem)] font-medium hover:bg-foreground/[0.04] aria-disabled:cursor-default aria-expanded:[&>svg]:rotate-180",
                  ring,
                  "focus-visible:-outline-offset-2"
                )}
              >
                {entry.label}
                <ChevronDownIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 transition-transform"
                />
              </AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel className="min-h-[4.75rem] px-4 sm:min-h-16 pb-4 text-sm text-pretty text-muted-foreground">
              {entry.body}
            </AccordionPanel>
          </AccordionItem>
        ))}
      </Accordion>
    </Measure>
  )
}

function ResizableDemo() {
  return (
    <Measure full>
      <Resizable className={cn("flex h-[max(10rem,41cqi)] bg-background", ink)}>
        <ResizablePanel
          defaultSize={38}
          minSize={20}
          className="flex flex-col gap-1 overflow-hidden p-4"
        >
          <span className={cn(label, "mb-2 text-muted-foreground")}>Files</span>
          {["page.tsx", "layout.tsx", "globals.css"].map((file) => (
            <span
              key={file}
              className="flex min-w-0 items-center gap-2 text-sm"
            >
              <FileIcon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{file}</span>
            </span>
          ))}
        </ResizablePanel>
        <ResizableHandle
          aria-label="Resize files"
          className="relative w-px shrink-0 bg-foreground outline-none after:absolute after:inset-y-0 after:-start-2 after:w-4 after:cursor-col-resize pointer-coarse:after:-start-5 pointer-coarse:after:w-11 focus-visible:bg-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-blue data-dragging:outline-2 data-dragging:outline-blue"
        >
          <span className="absolute top-1/2 left-1/2 h-8 w-2 -translate-1/2 border border-foreground bg-background" />
        </ResizableHandle>
        <ResizablePanel
          minSize={30}
          className="flex flex-col gap-3 overflow-hidden p-4"
        >
          <span className={cn(label, "text-muted-foreground")}>page.tsx</span>
          {[90, 70, 82, 45, 60].map((width, index) => (
            <span
              key={index}
              className="h-2 bg-foreground/15"
              style={{ width: `${width}%` }}
            />
          ))}
        </ResizablePanel>
      </Resizable>
    </Measure>
  )
}

const marks = [
  { value: "bold", label: "Bold", Icon: BoldIcon },
  { value: "italic", label: "Italic", Icon: ItalicIcon },
  { value: "underline", label: "Underline", Icon: UnderlineIcon },
]

const aligns = [
  { value: "left", label: "Align left", Icon: AlignLeftIcon },
  { value: "center", label: "Align center", Icon: AlignCenterIcon },
  { value: "right", label: "Align right", Icon: AlignRightIcon },
]

const toggle = cn(
  "flex size-8 items-center justify-center transition-colors @[22rem]:size-9 @[24rem]:size-10 hover:bg-foreground/[0.06] data-[state=on]:bg-foreground data-[state=on]:text-background [&_svg]:size-4",
  ring
)

function ToolbarDemo() {
  const [marked, setMarked] = React.useState(["bold"])
  const [align, setAlign] = React.useState("left")
  const [focused, setFocused] = React.useState("bold")
  const toolbarRef = React.useRef<HTMLDivElement>(null)
  const toggleMark = (value: string, pressed: boolean) => {
    setMarked((current) =>
      pressed
        ? current.includes(value)
          ? current
          : [...current, value]
        : current.filter((item) => item !== value)
    )
  }
  const onToolbarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const rootEl = toolbarRef.current
    if (!rootEl) return
    const buttons = [...rootEl.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]
    if (buttons.length === 0) return
    const currentIdx = buttons.findIndex((b) => b === document.activeElement)
    let nextIdx = -1
    if (e.key === "ArrowRight") {
      nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % buttons.length
    } else if (e.key === "ArrowLeft") {
      nextIdx = currentIdx === -1 ? buttons.length - 1 : (currentIdx - 1 + buttons.length) % buttons.length
    } else if (e.key === "Home") {
      nextIdx = 0
    } else if (e.key === "End") {
      nextIdx = buttons.length - 1
    }
    if (nextIdx >= 0) {
      e.preventDefault()
      const target = buttons[nextIdx]
      if (target) {
        const val = target.dataset["toolbarValue"]
        if (val) setFocused(val)
        target.focus()
      }
    }
  }
  return (
    <Measure full>
      <div className={cn("flex flex-col bg-background", ink)}>
        <div
          ref={toolbarRef}
          role="toolbar"
          aria-label="Formatting"
          onKeyDown={onToolbarKeyDown}
          className="flex flex-wrap items-center gap-1 border-b border-foreground p-1.5"
        >
          <div role="group" aria-label="Style" className="flex">
            {marks.map(({ value, label: name, Icon }) => (
              <Toggle
                key={value}
                pressed={marked.includes(value)}
                onChange={(pressed) => toggleMark(value, pressed)}
                ariaLabel={name}
                render={(p) => (
                  <button
                    {...(p as Record<string, unknown>)}
                    data-toolbar-value={value}
                    tabIndex={focused === value ? 0 : -1}
                    onFocus={() => setFocused(value)}
                    className={toggle}
                  />
                )}
              >
                <Icon aria-hidden="true" />
              </Toggle>
            ))}
          </div>
          <span role="separator" aria-orientation="vertical" className="mx-1 h-6 w-px bg-foreground/30" />
          <div role="group" aria-label="Alignment" className="flex">
            {aligns.map(({ value, label: name, Icon }) => (
              <Toggle
                key={value}
                pressed={align === value}
                onChange={(pressed) => {
                  if (pressed) setAlign(value)
                }}
                ariaLabel={name}
                render={(p) => (
                  <button
                    {...(p as Record<string, unknown>)}
                    data-toolbar-value={value}
                    tabIndex={focused === value ? 0 : -1}
                    onFocus={() => setFocused(value)}
                    className={toggle}
                  />
                )}
              >
                <Icon aria-hidden="true" />
              </Toggle>
            ))}
          </div>
        </div>
        <p
          className={cn(
            "p-[max(1rem,4.5cqi)] text-[length:clamp(0.875rem,3.6cqi,1.125rem)] leading-relaxed",
            marked.includes("bold") && "font-semibold",
            marked.includes("italic") && "italic",
            marked.includes("underline") && "underline underline-offset-4",
            align === "center" && "text-center",
            align === "right" && "text-end"
          )}
        >
          Every button is one arrow key away.
        </p>
      </div>
    </Measure>
  )
}

export {
  AccordionDemo,
  CalendarDemo,
  ColorDemo,
  CommandDemo,
  NumberInputDemo,
  OTPDemo,
  RatingDemo,
  ResizableDemo,
  SegmentedDemo,
  SliderDemo,
  SwitchDemo,
  TabsDemo,
  TokenInputDemo,
  ToolbarDemo,
  TreeDemo,
}

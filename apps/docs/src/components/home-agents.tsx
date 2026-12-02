// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import { Toggle } from "@bevelo/react/toggle"
import { cn } from "cn"
import { CheckIcon } from "lucide-react"
import * as React from "react"
import { useFit } from "./home-builds"
import { Numeral, Title } from "./home-posters"

const ink = "border border-foreground"
const ring =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue"
const label = "font-mono text-[10px] tracking-[0.06em] uppercase"
const action =
  "border-blue-solid bg-blue-solid text-white hover:bg-blue-solid-hover"
const press = cn(
  "inline-flex h-7 min-w-7 shrink-0 cursor-default items-center justify-center gap-1.5 bg-background px-2 font-mono text-[10px] tracking-[0.06em] uppercase select-none hover:bg-foreground/[0.06] data-[state=on]:bg-foreground data-[state=on]:text-background [&_svg]:size-3.5",
  ink,
  ring
)

type TransferLists = Record<string, string[]>

const lanes: Record<string, string> = {
  research: "Research",
  code: "Code",
  review: "Review",
  done: "Done",
}
const laneOrder = Object.keys(lanes)

const jobs: Record<string, { title: string; steps: string[] }> = {
  pricing: {
    title: "Compare pricing pages",
    steps: ["Thinking", "web_search pricing", "read 6 pages", "write table.md"],
  },
  feedback: {
    title: "Sort user feedback",
    steps: [
      "Thinking",
      "read feedback.csv",
      "group 212 notes",
      "write themes.md",
    ],
  },
  search: {
    title: "Add search to the docs",
    steps: [
      "Thinking",
      "grep Search",
      "read layout.tsx",
      "edit search.tsx",
      "run tests",
    ],
  },
  dark: {
    title: "Fix dark mode flash",
    steps: ["Thinking", "read theme.ts", "edit layout.tsx", "run tests"],
  },
  flaky: {
    title: "Fix the flaky test",
    steps: ["Thinking", "run tests x20", "read date.test.ts", "edit date.ts"],
  },
  billing: {
    title: "Review the billing PR",
    steps: ["Thinking", "read diff", "run tests", "write review"],
  },
  readme: { title: "Update the README", steps: ["Done"] },
}

const start: TransferLists = {
  research: ["pricing", "feedback"],
  code: ["search", "dark", "flaky"],
  review: ["billing"],
  done: ["readme"],
}

const progressStart: Record<string, number> = {
  pricing: 0.55,
  search: 0.3,
  billing: 0.7,
  readme: 1,
}
const speeds: Record<string, number> = {
  research: 0.035,
  code: 0.025,
  review: 0.05,
}

function AgentsDemo() {
  const [lists, setLists] = React.useState(start)
  const [progress, setProgress] = React.useState(progressStart)
  const [running, setRunning] = React.useState(false)
  const [draggingKey, setDraggingKey] = React.useState<string | null>(null)
  const latest = React.useRef({ lists, progress })
  latest.current = { lists, progress }
  const laneRefs = React.useRef<Record<string, HTMLDivElement | null>>({})

  const busy = ["research", "code", "review"].some(
    (lane) => (lists[lane]?.length ?? 0) > 0
  )

  React.useEffect(() => {
    if (!running) {
      return
    }
    const id = window.setInterval(() => {
      const now = latest.current
      const next = { ...now.progress }
      let moved = now.lists
      for (const lane of Object.keys(speeds)) {
        const laneList = now.lists[lane] ?? []
        const key = laneList[0]
        const speed = speeds[lane] ?? 0.03
        if (!key) {
          continue
        }
        next[key] = Math.min(1, (next[key] ?? 0) + speed)
        if ((next[key] ?? 0) < 1) {
          continue
        }
        moved = {
          ...moved,
          [lane]: (moved[lane] ?? []).filter((item) => item !== key),
          done: [key, ...(moved.done ?? [])],
        }
      }
      setProgress(next)
      if (moved !== now.lists) {
        setLists(moved)
      }
      if (Object.keys(speeds).every((lane) => (moved[lane]?.length ?? 0) === 0)) {
        setRunning(false)
      }
    }, 160)
    return () => window.clearInterval(id)
  }, [running])

  const moveCard = React.useCallback(
    (cardKey: string, targetLane: string) => {
      setLists((prev) => {
        const currentLane = laneOrder.find((l) => (prev[l] ?? []).includes(cardKey))
        if (!currentLane || currentLane === targetLane) return prev
        const next: TransferLists = {
          ...prev,
          [currentLane]: (prev[currentLane] ?? []).filter((item) => item !== cardKey),
          [targetLane]: [cardKey, ...(prev[targetLane] ?? [])],
        }
        setProgress((p) => {
          const updated = { ...p }
          if (targetLane !== "done" && (updated[cardKey] ?? 0) >= 1) {
            updated[cardKey] = 0
          }
          return updated
        })
        return next
      })
    },
    []
  )

  React.useEffect(() => {
    if (!draggingKey) return
    const onPointerUp = (e: PointerEvent) => {
      for (const lane of laneOrder) {
        const el = laneRefs.current[lane]
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom
        ) {
          moveCard(draggingKey, lane)
          break
        }
      }
      setDraggingKey(null)
    }
    window.addEventListener("pointerup", onPointerUp)
    window.addEventListener("pointercancel", onPointerUp)
    return () => {
      window.removeEventListener("pointerup", onPointerUp)
      window.removeEventListener("pointercancel", onPointerUp)
    }
  }, [draggingKey, moveCard])

  const restart = () => {
    setLists(start)
    setProgress({})
    setRunning(true)
  }

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-4">
        <Title id="agents" max={6.5} className="-ms-[0.05em]">
          Agents.
        </Title>
        <div className="flex items-baseline gap-2">
          <Numeral className="text-[length:clamp(2rem,6cqi,3.5rem)]">
            {lists.done?.length ?? 0}/{Object.keys(jobs).length}
          </Numeral>
          <span className={cn(label, "text-muted-foreground")}>tasks done</span>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          {busy ? (
            <Toggle
              ariaLabel={running ? "Pause the agents" : "Run the agents"}
              pressed={running}
              onChange={setRunning}
              render={(p) => (
                <button
                  {...(p as Record<string, unknown>)}
                  className={press}
                />
              )}
            >
              {running ? "Pause" : "Run"}
            </Toggle>
          ) : (
            <button type="button" onClick={restart} className={press}>
              Run again
            </button>
          )}
          <span
            aria-live="polite"
            className={cn(label, "text-muted-foreground")}
          >
            {!busy ? "All done" : running ? "Working" : "Paused"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 @[34rem]:grid-cols-4">
          {laneOrder.map((lane) => {
            const laneItems = lists[lane] ?? []
            return (
            <div
              key={lane}
              className={cn("flex min-w-0 flex-col bg-background", ink)}
            >
              <div className="flex h-9 items-center justify-between gap-2 border-b border-foreground px-2.5">
                <span className={label}>{lanes[lane]}</span>
                {lane !== "done" && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 transition-colors",
                      running && laneItems.length
                        ? "animate-pulse bg-foreground"
                        : "bg-foreground/20"
                    )}
                  />
                )}
              </div>
              <div
                ref={(el) => {
                  laneRefs.current[lane] = el
                }}
                role="listbox"
                aria-label={lanes[lane]}
                className="flex min-h-[20rem] flex-1 flex-col gap-2 p-2"
              >
                {laneItems.map((key, index) => {
                  const job = jobs[key] ?? { title: key, steps: ["Done"] }
                  const done = lane === "done"
                  const active = !done && index === 0
                  const amount = progress[key] ?? 0
                  const step =
                    job.steps[
                      Math.min(
                        job.steps.length - 1,
                        Math.floor(amount * job.steps.length)
                      )
                    ]
                  return (
                    <div
                      key={key}
                      role="option"
                      aria-selected={draggingKey === key ? "true" : "false"}
                      tabIndex={0}
                      data-dragging={draggingKey === key ? "" : undefined}
                      style={{ touchAction: "none", userSelect: "none" }}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return
                        setDraggingKey(key)
                      }}
                      onKeyDown={(e) => {
                        const curIdx = laneOrder.indexOf(lane)
                        const nextLane = laneOrder[curIdx + 1]
                        const prevLane = laneOrder[curIdx - 1]
                        if (e.key === "ArrowRight" && nextLane) {
                          e.preventDefault()
                          moveCard(key, nextLane)
                        } else if (e.key === "ArrowLeft" && prevLane) {
                          e.preventDefault()
                          moveCard(key, prevLane)
                        }
                      }}
                      className={cn(
                        "flex shrink-0 cursor-grab flex-col bg-background text-[13px] leading-snug data-dragging:opacity-30 aria-selected:border-dashed",
                        ink,
                        ring,
                        done
                          ? "h-9 justify-center border-foreground/30 px-2.5 text-muted-foreground"
                          : "h-[5.25rem] justify-between p-2.5",
                        active && running && "border-2 p-[9px]"
                      )}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className={done ? "truncate" : "line-clamp-2"}>
                          {job.title}
                        </span>
                        {done && (
                          <CheckIcon
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                          />
                        )}
                      </span>
                      {!done && (
                        <span className="flex flex-col gap-1.5">
                          <span className="truncate font-mono text-[10px] text-muted-foreground">
                            {active ? `→ ${step}` : "Queued"}
                          </span>
                          <span
                            aria-hidden="true"
                            className="h-0.5 w-full bg-foreground/10"
                          >
                            <span
                              className="block h-full bg-foreground transition-[width] duration-150"
                              style={{ width: `${amount * 100}%` }}
                            />
                          </span>
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
            )
          })}
        </div>
      </div>
    </>
  )
}

type Step = {
  value: string
  label: string
  kind: string
  input: boolean
  output: boolean
}
type Wire = { from: string; to: string }
type Point = { x: number; y: number }

const nodeSize = { width: 150, height: 56 }

const steps: Step[] = [
  {
    value: "email",
    label: "New email",
    kind: "Trigger",
    input: false,
    output: true,
  },
  {
    value: "docs",
    label: "Fetch docs",
    kind: "Tool",
    input: false,
    output: true,
  },
  {
    value: "summarize",
    label: "Summarize",
    kind: "Model",
    input: true,
    output: true,
  },
  {
    value: "slack",
    label: "Send to Slack",
    kind: "Action",
    input: true,
    output: false,
  },
]

const layouts = {
  wide: {
    world: { width: 640, height: 400 },
    vertical: false,
    placed: {
      email: { x: 24, y: 64 },
      docs: { x: 24, y: 280 },
      summarize: { x: 252, y: 172 },
      slack: { x: 466, y: 172 },
    } as Record<string, Point>,
  },
  tall: {
    world: { width: 320, height: 470 },
    vertical: true,
    placed: {
      email: { x: 4, y: 16 },
      docs: { x: 166, y: 16 },
      summarize: { x: 85, y: 206 },
      slack: { x: 85, y: 396 },
    } as Record<string, Point>,
  },
}
type Layout = keyof typeof layouts

const wired: Wire[] = [
  { from: "email:out", to: "summarize:in" },
  { from: "docs:out", to: "summarize:in" },
]

const nodeOf = (port: string) => port.slice(0, port.lastIndexOf(":"))
const stepOf = (key: string) => steps.find((step) => step.value === key)!

function portPoint(
  positions: Record<string, Point>,
  layout: Layout,
  port: string
) {
  const key = nodeOf(port)
  const at = positions[key] ?? { x: 0, y: 0 }
  const out = port.endsWith(":out")
  const vertical = layouts[layout].vertical
  return {
    x:
      at.x +
      (vertical ? nodeSize.width / 2 : out ? nodeSize.width : 0),
    y:
      at.y +
      (vertical ? (out ? nodeSize.height : 0) : nodeSize.height / 2),
  }
}

function curve(
  layout: Layout,
  from: { x: number; y: number },
  to: { x: number; y: number }
) {
  if (layouts[layout].vertical) {
    const reach = Math.max(40, Math.abs(to.y - from.y) / 2)
    return `M${from.x},${from.y} C${from.x},${from.y + reach} ${to.x},${to.y - reach} ${to.x},${to.y}`
  }
  const reach = Math.max(40, Math.abs(to.x - from.x) / 2)
  return `M${from.x},${from.y} C${from.x + reach},${from.y} ${to.x - reach},${to.y} ${to.x},${to.y}`
}

function order(edges: Wire[]) {
  const level: Record<string, number> = {}
  for (const step of steps) {
    if (!step.input) {
      level[step.value] = 0
    }
  }
  for (let pass = 0; pass < steps.length; pass++) {
    for (const edge of edges) {
      const from = level[nodeOf(edge.from)]
      if (from === undefined) {
        continue
      }
      const to = nodeOf(edge.to)
      level[to] = Math.max(level[to] ?? 0, from + 1)
    }
  }
  return level
}

const portClass =
  "absolute size-2.5 cursor-crosshair border border-foreground bg-background after:absolute after:-inset-2.5 data-[connect=candidate]:border-2 data-[connect=source]:bg-foreground data-[connect=target]:bg-foreground"

function canConnectPorts(from: string, to: string, existing: Wire[]): boolean {
  if (from === to || nodeOf(from) === nodeOf(to)) return false
  const outToIn = from.endsWith(":out") && to.endsWith(":in")
  const inToOut = from.endsWith(":in") && to.endsWith(":out")
  if (!outToIn && !inToOut) return false
  const [normFrom, normTo] = outToIn ? [from, to] : [to, from]
  return !existing.some((edge) => edge.from === normFrom && edge.to === normTo)
}

function normalizeWire(from: string, to: string): Wire {
  return from.endsWith(":out") ? { from, to } : { from: to, to: from }
}

function FlowDemo() {
  const [edges, setEdges] = React.useState<Wire[]>(wired)
  const [run, setRun] = React.useState<Record<string, "running" | "done">>({})
  const [frame, fit] = useFit(layouts.wide.world.width)
  const layout: Layout = fit * layouts.wide.world.width < 480 ? "tall" : "wide"
  const { world, vertical } = layouts[layout]
  const width = fit * layouts.wide.world.width
  const scale = layout === "tall" ? Math.min(1, width / world.width) : fit

  const [positionsByLayout, setPositionsByLayout] = React.useState<
    Record<Layout, Record<string, Point>>
  >({
    wide: { ...layouts.wide.placed },
    tall: { ...layouts.tall.placed },
  })
  const positions = positionsByLayout[layout]

  const [draggingNode, setDraggingNode] = React.useState<string | null>(null)
  const [connecting, setConnecting] = React.useState<{
    from: string
    x: number
    y: number
    target: string | null
  } | null>(null)

  const worldRef = React.useRef<HTMLDivElement>(null)
  const dragNodeRef = React.useRef<{
    key: string
    startX: number
    startY: number
    origin: Point
  } | null>(null)
  const connectRef = React.useRef<{
    from: string
    target: string | null
    keyboard?: boolean
  } | null>(null)
  const stateRef = React.useRef({ layout, scale, edges, positions })
  stateRef.current = { layout, scale, edges, positions }

  const findNearestCandidate = React.useCallback(
    (clientX: number, clientY: number, from: string): string | null => {
      const worldEl = worldRef.current
      if (!worldEl) return null
      const currentEdges = stateRef.current.edges
      let bestKey: string | null = null
      let bestDist = 36
      const portEls = worldEl.querySelectorAll<HTMLElement>("[data-port]")
      for (const el of portEls) {
        const key = el.dataset["port"]
        if (!key || !canConnectPorts(from, key, currentEdges)) continue
        const r = el.getBoundingClientRect()
        const cx = r.left + r.width / 2
        const cy = r.top + r.height / 2
        const d = Math.hypot(cx - clientX, cy - clientY)
        if (d <= bestDist) {
          bestDist = d
          bestKey = key
        }
      }
      if (bestKey) return bestKey
      const under = document.elementFromPoint(clientX, clientY)
      const nodeKey = under?.closest<HTMLElement>("[data-node]")?.dataset["node"]
      if (nodeKey) {
        const candidate = `${nodeKey}${from.endsWith(":out") ? ":in" : ":out"}`
        if (
          worldEl.querySelector(`[data-port="${candidate}"]`) &&
          canConnectPorts(from, candidate, currentEdges)
        ) {
          return candidate
        }
      }
      return null
    },
    []
  )

  const timers = React.useRef<number[]>([])
  React.useEffect(() => () => timers.current.forEach(clearTimeout), [])

  React.useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const { layout: curLayout, scale: curScale } = stateRef.current
      const safeScale = curScale > 0 ? curScale : 1
      const w = layouts[curLayout].world
      const dn = dragNodeRef.current
      if (dn) {
        const dx = (e.clientX - dn.startX) / safeScale
        const dy = (e.clientY - dn.startY) / safeScale
        const nx = Math.min(
          Math.max(Math.round((dn.origin.x + dx) / 8) * 8, 0),
          w.width - nodeSize.width
        )
        const ny = Math.min(
          Math.max(Math.round((dn.origin.y + dy) / 8) * 8, 0),
          w.height - nodeSize.height
        )
        setPositionsByLayout((prev) => ({
          ...prev,
          [curLayout]: {
            ...prev[curLayout],
            [dn.key]: { x: nx, y: ny },
          },
        }))
        return
      }
      const conn = connectRef.current
      if (conn && !conn.keyboard && worldRef.current) {
        const rect = worldRef.current.getBoundingClientRect()
        const x = (e.clientX - rect.left) / safeScale
        const y = (e.clientY - rect.top) / safeScale
        const target = findNearestCandidate(e.clientX, e.clientY, conn.from)
        conn.target = target
        setConnecting({ from: conn.from, x, y, target })
      }
    }

    const onUp = (e: PointerEvent) => {
      if (dragNodeRef.current) {
        dragNodeRef.current = null
        setDraggingNode(null)
      }
      const conn = connectRef.current
      if (conn && !conn.keyboard) {
        connectRef.current = null
        const target =
          findNearestCandidate(e.clientX, e.clientY, conn.from) ?? conn.target
        if (target && canConnectPorts(conn.from, target, stateRef.current.edges)) {
          const wire = normalizeWire(conn.from, target)
          setEdges((prev) =>
            prev.some((edge) => edge.from === wire.from && edge.to === wire.to)
              ? prev
              : [...prev, wire]
          )
          setRun({})
        }
        setConnecting(null)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && connectRef.current) {
        connectRef.current = null
        setConnecting(null)
      }
    }

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [findNearestCandidate])

  const level = order(edges)
  const sent = level.slack !== undefined
  const done = Object.values(run).filter((value) => value === "done").length
  const finished = done > 0 && done === Object.keys(level).length

  const go = () => {
    timers.current.forEach(clearTimeout)
    setRun({})
    const depth = Math.max(...Object.values(level))
    const keys = (at: number) =>
      Object.keys(level).filter((key) => level[key] === at)
    timers.current = Array.from({ length: depth + 1 }, (_, at) => [
      window.setTimeout(
        () =>
          setRun((current) => ({
            ...current,
            ...Object.fromEntries(keys(at).map((key) => [key, "running"])),
          })),
        at * 700 + 50
      ),
      window.setTimeout(
        () =>
          setRun((current) => ({
            ...current,
            ...Object.fromEntries(keys(at).map((key) => [key, "done"])),
          })),
        at * 700 + 650
      ),
    ]).flat()
  }

  const status = finished
    ? sent
      ? "Posted a summary to #support"
      : "Nothing sent. Wire up Send to Slack."
    : Object.values(run).includes("running")
      ? "Running"
      : sent
        ? "Ready"
        : "Drag from Summarize to Send to Slack"

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-4">
        <Title id="workflow" max={6.5} className="-ms-[0.05em]">
          Workflow.
        </Title>
        <div className="flex items-baseline gap-2">
          <Numeral className="text-[length:clamp(2rem,6cqi,3.5rem)]">
            {done}/{steps.length}
          </Numeral>
          <span className={cn(label, "text-muted-foreground")}>steps run</span>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={go} className={cn(press, action)}>
            Run
          </button>
          <span
            aria-live="polite"
            className={cn(label, "text-muted-foreground")}
          >
            {status}
          </span>
        </div>
        <div ref={frame} className={cn("overflow-hidden bg-background", ink)}>
          <div
            className="mx-auto"
            style={{ height: world.height * scale, width: world.width * scale }}
          >
            <div
              ref={worldRef}
              dir="ltr"
              role="application"
              aria-label="Workflow"
              style={{
                position: "relative",
                width: world.width,
                height: world.height,
                transform: `scale(${scale})`,
                transformOrigin: "0 0",
              }}
            >
              <svg
                aria-hidden="true"
                width={world.width}
                height={world.height}
                className="pointer-events-none absolute inset-0 overflow-visible fill-none"
              >
                {edges.map((edge) => (
                  <path
                    key={`${edge.from}>${edge.to}`}
                    d={curve(
                      layout,
                      portPoint(positions, layout, edge.from),
                      portPoint(positions, layout, edge.to)
                    )}
                    className={cn(
                      "stroke-[1.5] transition-colors",
                      run[nodeOf(edge.from)] === "done"
                        ? "stroke-foreground [stroke-width:2.5]"
                        : "stroke-foreground"
                    )}
                  />
                ))}
                {connecting && (
                  <path
                    d={curve(
                      layout,
                      portPoint(
                        positions,
                        layout,
                        connecting.from.endsWith(":out")
                          ? connecting.from
                          : connecting.target ?? connecting.from
                      ),
                      connecting.from.endsWith(":out")
                        ? connecting.target
                          ? portPoint(positions, layout, connecting.target)
                          : { x: connecting.x, y: connecting.y }
                        : connecting.target
                          ? portPoint(positions, layout, connecting.from)
                          : { x: connecting.x, y: connecting.y }
                    )}
                    className="stroke-foreground stroke-[1.5] [stroke-dasharray:4_4]"
                  />
                )}
              </svg>
              {steps.map((step) => {
                const at = positions[step.value] ?? { x: 0, y: 0 }
                const state = run[step.value]
                const inId = `${step.value}:in`
                const outId = `${step.value}:out`
                const links = edges
                  .filter((edge) => nodeOf(edge.from) === step.value)
                  .map((edge) => stepOf(nodeOf(edge.to)).label)
                return (
                  <div
                    key={step.value}
                    data-node={step.value}
                    role="button"
                    aria-roledescription="node"
                    aria-label={`${step.kind}, ${step.label}`}
                    aria-description={
                      links.length ? `Connected to ${links.join(", ")}.` : undefined
                    }
                    tabIndex={0}
                    data-dragging={draggingNode === step.value ? "" : undefined}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return
                      e.preventDefault()
                      dragNodeRef.current = {
                        key: step.value,
                        startX: e.clientX,
                        startY: e.clientY,
                        origin: { ...at },
                      }
                      setDraggingNode(step.value)
                    }}
                    onKeyDown={(e) => {
                      const conn = connectRef.current
                      if (conn?.keyboard) {
                        const candidates = steps
                          .filter((s) => s.input)
                          .map((s) => `${s.value}:in`)
                          .filter((p) => canConnectPorts(conn.from, p, edges))
                        if (
                          e.key === "ArrowRight" ||
                          e.key === "ArrowDown" ||
                          e.key === "ArrowLeft" ||
                          e.key === "ArrowUp"
                        ) {
                          e.preventDefault()
                          if (candidates.length > 0) {
                            const idx = conn.target
                              ? candidates.indexOf(conn.target)
                              : -1
                            const dir =
                              e.key === "ArrowRight" || e.key === "ArrowDown"
                                ? 1
                                : -1
                            const nextTarget =
                              candidates[
                                (idx + dir + candidates.length) %
                                  candidates.length
                              ] ?? null
                            conn.target = nextTarget
                            if (nextTarget) {
                              const pt = portPoint(positions, layout, nextTarget)
                              setConnecting({
                                from: conn.from,
                                x: pt.x,
                                y: pt.y,
                                target: nextTarget,
                              })
                            }
                          }
                          return
                        }
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          connectRef.current = null
                          if (conn.target) {
                            const wire = normalizeWire(conn.from, conn.target)
                            setEdges((prev) =>
                              prev.some(
                                (edge) =>
                                  edge.from === wire.from && edge.to === wire.to
                              )
                                ? prev
                                : [...prev, wire]
                            )
                            setRun({})
                          }
                          setConnecting(null)
                          return
                        }
                        if (e.key === "Escape") {
                          e.preventDefault()
                          connectRef.current = null
                          setConnecting(null)
                          return
                        }
                      }
                      const d = e.shiftKey ? 24 : 8
                      let nx = at.x
                      let ny = at.y
                      if (e.key === "ArrowLeft") nx -= d
                      else if (e.key === "ArrowRight") nx += d
                      else if (e.key === "ArrowUp") ny -= d
                      else if (e.key === "ArrowDown") ny += d
                      else if (
                        e.key.toLowerCase() === "c" &&
                        !e.ctrlKey &&
                        !e.metaKey &&
                        step.output
                      ) {
                        e.preventDefault()
                        connectRef.current = {
                          from: outId,
                          target: null,
                          keyboard: true,
                        }
                        const pt = portPoint(positions, layout, outId)
                        setConnecting({
                          from: outId,
                          x: pt.x,
                          y: pt.y,
                          target: null,
                        })
                        return
                      } else if (
                        (e.key === "Backspace" || e.key === "Delete") &&
                        !e.metaKey
                      ) {
                        e.preventDefault()
                        setEdges((prev) =>
                          prev.filter(
                            (edge) =>
                              nodeOf(edge.from) !== step.value &&
                              nodeOf(edge.to) !== step.value
                          )
                        )
                        return
                      } else {
                        return
                      }
                      e.preventDefault()
                      nx = Math.min(Math.max(nx, 0), world.width - nodeSize.width)
                      ny = Math.min(Math.max(ny, 0), world.height - nodeSize.height)
                      setPositionsByLayout((prev) => ({
                        ...prev,
                        [layout]: {
                          ...prev[layout],
                          [step.value]: { x: nx, y: ny },
                        },
                      }))
                    }}
                    style={{
                      position: "absolute",
                      left: at.x,
                      top: at.y,
                      width: nodeSize.width,
                      height: nodeSize.height,
                      touchAction: "none",
                    }}
                    className={cn(
                      "flex cursor-grab flex-col justify-center gap-1 bg-background px-3 transition-colors select-none data-dragging:cursor-grabbing",
                      ink,
                      ring,
                      state === "running" && "border-2 px-[11px]",
                      state === "done" && "bg-foreground text-background"
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          label,
                          state ? "opacity-80" : "text-muted-foreground"
                        )}
                      >
                        {step.kind}
                      </span>
                      {state === "running" && (
                        <span
                          aria-hidden="true"
                          className="size-1.5 animate-pulse bg-current"
                        />
                      )}
                      {state === "done" && (
                        <CheckIcon aria-hidden="true" className="size-3" />
                      )}
                    </span>
                    <span className="text-[14px] font-medium">
                      {step.label}
                    </span>
                    {step.input && (
                      <span
                        aria-hidden="true"
                        data-port={inId}
                        data-connect={
                          connecting?.from === inId
                            ? "source"
                            : connecting?.target === inId
                              ? "target"
                              : connecting &&
                                  canConnectPorts(connecting.from, inId, edges)
                                ? "candidate"
                                : undefined
                        }
                        style={{ touchAction: "none" }}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          e.preventDefault()
                          connectRef.current = { from: inId, target: null }
                          const pt = portPoint(positions, layout, inId)
                          setConnecting({
                            from: inId,
                            x: pt.x,
                            y: pt.y,
                            target: null,
                          })
                        }}
                        className={cn(
                          portClass,
                          vertical
                            ? "-top-[5px] left-1/2 -translate-x-1/2"
                            : "top-1/2 -left-[5px] -translate-y-1/2"
                        )}
                      />
                    )}
                    {step.output && (
                      <span
                        aria-hidden="true"
                        data-port={outId}
                        data-connect={
                          connecting?.from === outId
                            ? "source"
                            : connecting?.target === outId
                              ? "target"
                              : connecting &&
                                  canConnectPorts(connecting.from, outId, edges)
                                ? "candidate"
                                : undefined
                        }
                        style={{ touchAction: "none" }}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          e.preventDefault()
                          connectRef.current = { from: outId, target: null }
                          const pt = portPoint(positions, layout, outId)
                          setConnecting({
                            from: outId,
                            x: pt.x,
                            y: pt.y,
                            target: null,
                          })
                        }}
                        className={cn(
                          portClass,
                          vertical
                            ? "-bottom-[5px] left-1/2 -translate-x-1/2"
                            : "top-1/2 -right-[5px] -translate-y-1/2"
                        )}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

export { AgentsDemo, FlowDemo }

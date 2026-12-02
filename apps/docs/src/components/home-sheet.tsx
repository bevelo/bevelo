// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import {
  cellBounds,
  createCellRange,
  createGridFocus,
  createUndoStack,
  type CellAddress,
  type CellRange,
} from "@bevelo/core"
import { cn } from "cn"
import { Redo2Icon, SparklesIcon, Undo2Icon } from "lucide-react"
import * as React from "react"
import { Numeral, Title } from "./home-posters"

type Cells = Record<string, string>

const ink = "border border-foreground"
const ring =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue"
const label = "font-mono text-[10px] tracking-[0.06em] uppercase"
const action =
  "border-blue-solid bg-blue-solid text-white hover:bg-blue-solid-hover"
const press = cn(
  "inline-flex h-7 min-w-7 shrink-0 cursor-default items-center justify-center gap-1.5 bg-background px-2 font-mono text-[10px] tracking-[0.06em] uppercase select-none hover:bg-foreground/[0.06] disabled:opacity-40 [&_svg]:size-3.5",
  ink,
  ring
)

const rows = 7
const cols = 4
const columnName = (col: number) => String.fromCharCode(65 + col)
const cellName = ({ row, column }: CellAddress) => `${columnName(column)}${row + 1}`

const start: Cells = {
  A1: "Customer",
  B1: "Feedback",
  C1: "Feeling",
  D1: "Next step",
  A2: "Acme",
  B2: "Checkout keeps timing out on my phone.",
  A3: "Globex",
  B3: "Love the new dashboard, it's so much faster.",
  A4: "Initech",
  B4: "We can't roll this out until you support SSO.",
  A5: "Umbrella",
  B5: "The pricing page is confusing for teams.",
  A6: "Hooli",
  B6: "Exports are great, but the dates in the CSV are wrong.",
  A7: "Stark",
  B7: "Support answered in minutes. Thank you!",
}

const answers: Cells = {
  C2: "Frustrated",
  C3: "Happy",
  C4: "Blocked",
  C5: "Confused",
  C6: "Mixed",
  C7: "Happy",
  D2: "Fix the mobile checkout",
  D3: "Ask for a quote",
  D4: "Share the SSO date",
  D5: "Add a team example",
  D6: "Fix CSV date format",
  D7: "Thank the support team",
}

function selectedNames(
  range: CellRange | null,
  active: CellAddress | null
): string[] {
  if (!range) {
    return active ? [cellName(active)] : []
  }
  const b = cellBounds(range)
  const names: string[] = []
  for (let r = b.top; r <= b.bottom; r++) {
    for (let c = b.left; c <= b.right; c++) {
      names.push(cellName({ row: r, column: c }))
    }
  }
  return names
}

function SheetDemo() {
  const [cells, setCells] = React.useState(start)
  const [pending, setPending] = React.useState<string[]>([])
  const [active, setActive] = React.useState<CellAddress | null>(null)
  const [range, setRange] = React.useState<CellRange | null>(null)
  const [editing, setEditing] = React.useState<string | null>(null)
  const [draft, setDraft] = React.useState("")
  const [note, setNote] = React.useState(
    "Select cells under Feeling or Next step, then press Run"
  )
  const editingRef = React.useRef<string | null>(null)
  editingRef.current = editing
  const gridRef = React.useRef<HTMLDivElement>(null)
  const focusEngineRef = React.useRef<ReturnType<typeof createGridFocus> | null>(
    null
  )
  if (!focusEngineRef.current) {
    focusEngineRef.current = createGridFocus({
      columns: () => cols,
      rows: () => rows,
    })
  }
  const stackRef = React.useRef<ReturnType<typeof createUndoStack<Cells>> | null>(
    null
  )
  if (!stackRef.current) {
    const s = createUndoStack<Cells>()
    s.record(start)
    stackRef.current = s
  }
  const timers = React.useRef<number[]>([])
  React.useEffect(() => () => timers.current.forEach(clearTimeout), [])

  React.useEffect(() => {
    const scope = gridRef.current
    if (!scope) return
    const behavior = createCellRange({
      disabled: () => editingRef.current !== null,
      change: (next) => {
        if (!next) {
          setRange(null)
          return
        }
        setRange(next)
        setActive(next.end)
        focusEngineRef.current?.focus(next.end.row, next.end.column)
      },
    })
    const release = behavior.bind(scope, { cell: "[data-row][data-col]" })
    return () => {
      release()
      behavior.dispose()
    }
  }, [])

  const commit = (next: Cells) => {
    setCells(next)
    stackRef.current?.record(next)
  }

  const writeEntries = (entries: [string, string][]) => {
    const next = { ...cells }
    for (const [name, text] of entries) {
      const cleaned = text.trim()
      if (!cleaned) delete next[name]
      else next[name] = cleaned
    }
    commit(next)
  }

  const step = (direction: "undo" | "redo") => {
    if (pending.length) return
    const next = stackRef.current?.[direction]()
    if (!next) return
    setCells(next)
    setNote(direction === "undo" ? "Undone" : "Redone")
  }

  const run = (names: string[]) => {
    if (pending.length) return
    const targets = names.filter((name) => answers[name])
    if (!targets.length) {
      setNote("Select cells under Feeling or Next step first")
      return
    }
    setPending(targets)
    setNote(
      `Filling ${targets.length} ${targets.length === 1 ? "cell" : "cells"}`
    )
    let next = cells
    timers.current = targets.map((name, index) =>
      window.setTimeout(
        () => {
          const answer = answers[name]
          if (answer) next = { ...next, [name]: answer }
          setCells(next)
          setPending((current) => current.filter((item) => item !== name))
          if (index < targets.length - 1) return
          stackRef.current?.record(next)
          setNote(
            `Filled ${targets.length} ${targets.length === 1 ? "cell" : "cells"}. Press ⌘Z to undo`
          )
        },
        300 + index * 180
      )
    )
  }

  const beginEdit = (key: string, initialText?: string) => {
    setEditing(key)
    setDraft(initialText ?? cells[key] ?? "")
  }

  const commitEdit = (key: string) => {
    setEditing(null)
    writeEntries([[key, draft]])
  }

  const onCellKeyDown = (e: React.KeyboardEvent, cell: CellAddress) => {
    const key = cellName(cell)
    if (editing) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault()
      step(e.shiftKey ? "redo" : "undo")
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault()
      run(selectedNames(range, active))
      return
    }
    if (
      (e.key === "Delete" || e.key === "Backspace") &&
      !e.metaKey &&
      !e.ctrlKey
    ) {
      e.preventDefault()
      writeEntries(selectedNames(range, active).map((n) => [n, ""]))
      return
    }
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault()
      beginEdit(key)
      return
    }
    if (
      e.key.length === 1 &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey
    ) {
      e.preventDefault()
      beginEdit(key, e.key)
      return
    }
    const engine = focusEngineRef.current
    if (!engine) return
    engine.focus(cell.row, cell.column)
    const handled = engine.key(e.key, { ctrl: e.ctrlKey, meta: e.metaKey })
    if (!handled) return
    e.preventDefault()
    const target = engine.active()
    if (!target) return
    setActive(target)
    if (e.shiftKey) {
      setRange((prev) => ({
        anchor: prev?.anchor ?? cell,
        end: target,
      }))
    } else {
      setRange({ anchor: target, end: target })
    }
    const el = gridRef.current?.querySelector<HTMLElement>(
      `[data-cell="${cellName(target)}"]`
    )
    el?.focus()
  }

  const bounds = range ? cellBounds(range) : null
  const filled = Object.keys(answers).filter((name) => cells[name]).length

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-4">
        <Title id="spreadsheet" max={6.5} className="-ms-[0.05em]">
          Spreadsheet.
        </Title>
        <div className="flex items-baseline gap-2">
          <Numeral className="text-[length:clamp(2rem,6cqi,3.5rem)]">
            {filled}/{Object.keys(answers).length}
          </Numeral>
          <span className={cn(label, "text-muted-foreground")}>
            cells filled
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <div
          className={cn(
            "flex items-center gap-2 bg-background p-1.5 ps-3",
            ink
          )}
        >
          <SparklesIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
            Fill this in from the feedback
          </span>
          <button
            type="button"
            onClick={() => run(selectedNames(range, active))}
            className={cn(press, action)}
          >
            Run
          </button>
        </div>
        <div className="overflow-x-auto [scrollbar-width:none]">
          <div
            ref={gridRef}
            role="grid"
            aria-label="Customer feedback"
            aria-rowcount={rows}
            aria-colcount={cols + 1}
            aria-multiselectable="true"
            style={{
              display: "grid",
              gridTemplateColumns:
                "1.75rem minmax(4.5rem,0.7fr) minmax(0,2fr) minmax(5rem,0.8fr) minmax(0,1.4fr)",
            }}
            className={cn("min-w-[34rem] bg-background text-[13px]", ink)}
          >
            {Array.from({ length: rows }, (_, row) => {
              const rowSelected =
                !!bounds && row >= bounds.top && row <= bounds.bottom
              return (
                <div
                  key={row}
                  role="row"
                  aria-rowindex={row + 1}
                  style={{ display: "contents" }}
                >
                  <div
                    role="rowheader"
                    aria-colindex={1}
                    data-selected={rowSelected ? "" : undefined}
                    className="flex h-11 items-center justify-center border-e border-b border-foreground/15 font-mono text-[10px] text-muted-foreground tabular-nums data-selected:bg-foreground/[0.07] data-selected:text-foreground"
                  >
                    {row + 1}
                  </div>
                  {Array.from({ length: cols }, (_, col) => {
                    const cell: CellAddress = { row, column: col }
                    const key = cellName(cell)
                    const value = cells[key] ?? ""
                    const isActive =
                      active?.row === row && active?.column === col
                    const isSelected =
                      !!bounds &&
                      row >= bounds.top &&
                      row <= bounds.bottom &&
                      col >= bounds.left &&
                      col <= bounds.right
                    const isEditing = editing === key
                    const isPending = pending.includes(key)
                    const tabStop =
                      isActive || (!active && row === 0 && col === 0)
                    return (
                      <div
                        key={col}
                        role={row === 0 ? "columnheader" : "gridcell"}
                        aria-colindex={col + 2}
                        aria-label={`${key}${value ? `, ${value}` : ""}`}
                        aria-selected={isSelected ? "true" : "false"}
                        data-cell={key}
                        data-row={row}
                        data-col={col}
                        data-active={isActive ? "" : undefined}
                        data-selected={isSelected ? "" : undefined}
                        tabIndex={tabStop ? 0 : -1}
                        onFocus={() => {
                          focusEngineRef.current?.focus(row, col)
                          setActive(cell)
                        }}
                        onDoubleClick={() => beginEdit(key)}
                        onKeyDown={(e) => onCellKeyDown(e, cell)}
                        className={cn(
                          "relative flex h-11 min-w-0 cursor-cell items-center border-e border-b border-foreground/15 px-2 select-none last:border-e-0 data-selected:bg-foreground/[0.07] data-active:outline-2 data-active:-outline-offset-2 data-active:outline-foreground data-active:outline-solid",
                          row === 0 &&
                            "font-mono text-[10px] tracking-[0.06em] text-muted-foreground uppercase"
                        )}
                      >
                        {isEditing ? (
                          <input
                            type="text"
                            aria-label="Edit cell"
                            autoFocus
                            autoComplete="off"
                            spellCheck={false}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={() => commitEdit(key)}
                            onKeyDown={(e) => {
                              e.stopPropagation()
                              if (e.key === "Enter") {
                                e.preventDefault()
                                commitEdit(key)
                                const nextCell: CellAddress = {
                                  row: Math.min(rows - 1, row + 1),
                                  column: col,
                                }
                                focusEngineRef.current?.focus(
                                  nextCell.row,
                                  nextCell.column
                                )
                                setActive(nextCell)
                                setRange({ anchor: nextCell, end: nextCell })
                              } else if (e.key === "Escape") {
                                e.preventDefault()
                                setEditing(null)
                              }
                            }}
                            className="h-full w-full bg-transparent outline-none pointer-coarse:text-base"
                          />
                        ) : isPending ? (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2/3 animate-pulse bg-foreground/15"
                          />
                        ) : (
                          <span className="truncate">{value}</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Undo"
            onClick={() => step("undo")}
            className={press}
          >
            <Undo2Icon aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Redo"
            onClick={() => step("redo")}
            className={press}
          >
            <Redo2Icon aria-hidden="true" />
          </button>
          <span
            aria-live="polite"
            className={cn(label, "ms-1 truncate text-muted-foreground")}
          >
            {note}
          </span>
        </div>
      </div>
    </>
  )
}

export { SheetDemo }

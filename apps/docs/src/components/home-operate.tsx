// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client"

import { createAgent, type AgentAction, type AgentNode } from "@bevelo/react/agent"
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@bevelo/react/number-input"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@bevelo/react/segmented-control"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select"
import { Switch } from "@bevelo/react/switch"
import { cn } from "cn"
import { CheckIcon, ChevronDownIcon, MinusIcon, PlusIcon } from "lucide-react"
import * as React from "react"

const agent = typeof window === "undefined" ? undefined : createAgent()

const ink = "border border-foreground"
const ring =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue"
const label = "font-mono text-[10px] tracking-[0.06em] uppercase"

const regions = [
  { value: "europe", label: "Europe" },
  { value: "north-america", label: "North America" },
  { value: "asia-pacific", label: "Asia Pacific" },
]

const plans = ["Hobby", "Pro", "Team"]

const fieldOrder = ["Region", "Plan", "Instances", "Preview deployments"]

const prompt: { text: string; ref?: string }[] = [
  { text: "Move the project to Asia Pacific", ref: "Region" },
  { text: ", " },
  { text: "switch to Pro", ref: "Plan" },
  { text: ", " },
  { text: "run 3 instances", ref: "Instances" },
  { text: " and " },
  { text: "turn on preview deployments", ref: "Preview deployments" },
  { text: "." },
]

type Entry =
  | { type: "user" }
  | { type: "call"; code: string; lines: string[] }
  | { type: "act"; ref: string; code: string; lines: string[] }
  | { type: "note"; text: string }

function flattenNodes(root: AgentNode): AgentNode[] {
  const out: AgentNode[] = [root]
  for (const child of root.children ?? []) {
    out.push(...flattenNodes(child))
  }
  return out
}

function fieldNameOf(node: AgentNode): string | undefined {
  if (node.component === "select") return "Region"
  if (node.component === "segmented-control") return "Plan"
  if (node.component === "number-input" && node.role === "spinbutton") {
    return "Instances"
  }
  if (node.component === "switch" && node.role === "switch") {
    return "Preview deployments"
  }
  return undefined
}

function readControls(scope: Element) {
  if (!agent) return new Map<string, AgentNode>()
  const snap = agent.snapshot(scope)
  const nodes = flattenNodes(snap.tree)
  const byField = new Map<string, AgentNode>()
  for (const node of nodes) {
    const field = fieldNameOf(node)
    if (field && !byField.has(field)) {
      byField.set(field, node)
    }
  }
  return byField
}

function stateOf(node: AgentNode) {
  if (node.states?.checked !== undefined) {
    return String(node.states.checked)
  }
  if (node.component === "segmented-control") {
    const checkedRadio = node.children?.find((c) => c.states?.checked === true)
    if (checkedRadio) return JSON.stringify(checkedRadio.name)
  }
  if (node.component === "number-input" && node.value === undefined) {
    const spin = node.children?.find((c) => c.role === "spinbutton")
    if (spin?.value !== undefined) return JSON.stringify(spin.value)
  }
  return JSON.stringify(node.value ?? "")
}

function Field({
  name,
  changed,
  active,
  children,
}: {
  name: string
  changed: boolean
  active: boolean
  children: React.ReactNode
}) {
  return (
    <div
      data-field={name}
      className={cn(
        "flex flex-col gap-2 outline-offset-[6px] transition-[outline-color,outline-width] duration-300",
        active
          ? "outline-2 outline-solid outline-blue"
          : changed
            ? "outline-1 outline-dashed outline-blue"
            : "outline-1 outline-dashed outline-transparent"
      )}
    >
      {children}
    </div>
  )
}

function Settings({
  formRef,
  changed,
  active,
}: {
  formRef: React.RefObject<HTMLDivElement | null>
  changed: string[]
  active: string | null
}) {
  return (
    <div
      ref={formRef}
      className={cn(
        "flex w-full max-w-md flex-col gap-4 bg-background p-4 @[36rem]:gap-6 @[36rem]:p-8",
        ink
      )}
    >
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-lg font-medium tracking-[-0.02em]">
          Project settings
        </span>
        <span className={cn(label, "text-muted-foreground")}>acme/web</span>
      </div>
      <Field
        name="Region"
        changed={changed.includes("Region")}
        active={active === "Region"}
      >
        <Select label="Region" defaultValue="europe" options={regions}>
          <SelectLabel className={cn(label, "text-muted-foreground")}>
            Region
          </SelectLabel>
          <SelectTrigger
            className={cn(
              "flex h-11 w-full items-center justify-between gap-3 bg-background px-3 text-[15px]",
              ink,
              ring
            )}
          >
            <SelectValue />
            <ChevronDownIcon aria-hidden="true" className="size-4" />
          </SelectTrigger>
          <SelectContent className="z-50 max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto bg-background p-1 ring-1 ring-foreground outline-none">
            {regions.map((entry) => (
              <SelectItem
                key={entry.value}
                value={entry.value}
                className="flex h-10 cursor-default items-center justify-between gap-3 px-3 text-[15px] outline-none select-none data-highlighted:bg-foreground data-highlighted:text-background"
              >
                {entry.label}
                <SelectItemIndicator>
                  <CheckIcon aria-hidden="true" className="size-4" />
                </SelectItemIndicator>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field
        name="Plan"
        changed={changed.includes("Plan")}
        active={active === "Plan"}
      >
        <span
          aria-hidden="true"
          className={cn(label, "text-muted-foreground")}
        >
          Plan
        </span>
        <SegmentedControl
          aria-label="Plan"
          defaultValue="hobby"
          className={cn("relative grid grid-cols-3 bg-background", ink)}
        >
          <SegmentedControlIndicator className="absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) bg-foreground transition-[left,width] duration-200" />
          {plans.map((entry) => (
            <SegmentedControlItem
              key={entry}
              value={entry.toLowerCase()}
              className={cn(
                "relative h-10 text-[14px] text-muted-foreground transition-colors data-checked:text-background",
                ring
              )}
            >
              {entry}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </Field>
      <Field
        name="Instances"
        changed={changed.includes("Instances")}
        active={active === "Instances"}
      >
        <span
          aria-hidden="true"
          className={cn(label, "text-muted-foreground")}
        >
          Instances
        </span>
        <NumberInput defaultValue={1} min={1} max={10}>
          <NumberInputGroup
            aria-label="Instances"
            className={cn(
              "flex h-11 w-full items-center bg-background",
              ink,
              "has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-offset-2 has-focus-visible:outline-blue"
            )}
          >
            <NumberInputDecrement
              aria-label="Fewer instances"
              className="flex h-full w-11 items-center justify-center border-e border-foreground outline-none hover:bg-foreground/[0.06] [&_svg]:size-4"
            >
              <MinusIcon aria-hidden="true" />
            </NumberInputDecrement>
            <NumberInputControl
              aria-label="Instances"
              className="w-full min-w-0 flex-1 bg-transparent text-center text-[15px] tabular-nums outline-none pointer-coarse:text-base"
            />
            <NumberInputIncrement
              aria-label="More instances"
              className="flex h-full w-11 items-center justify-center border-s border-foreground outline-none hover:bg-foreground/[0.06] [&_svg]:size-4"
            >
              <PlusIcon aria-hidden="true" />
            </NumberInputIncrement>
          </NumberInputGroup>
        </NumberInput>
      </Field>
      <Field
        name="Preview deployments"
        changed={changed.includes("Preview deployments")}
        active={active === "Preview deployments"}
      >
        <label className="flex items-center justify-between gap-4">
          <span className="flex flex-col gap-0.5">
            <span className="text-[15px]">Preview deployments</span>
            <span className="hidden text-sm text-muted-foreground @[36rem]:inline">
              A link for every pull request.
            </span>
          </span>
          <Switch
            ariaLabel="Preview deployments"
            defaultChecked={false}
            indicator={
              <span className="block size-3 bg-foreground transition-transform group-data-[state=on]/switch:translate-x-4 group-data-[state=on]/switch:bg-background rtl:group-data-[state=on]/switch:-translate-x-4" />
            }
            className={cn(
              "group/switch inline-flex h-5 w-9 shrink-0 items-center bg-background p-[3px] transition-colors data-[state=on]:bg-foreground",
              ink,
              ring
            )}
          />
        </label>
      </Field>
    </div>
  )
}

function Prompt({
  active,
  changed,
}: {
  active: string | null
  changed: string[]
}) {
  return prompt.map((part, index) => (
    <span
      key={index}
      className={cn(
        "box-decoration-clone transition-colors duration-300",
        part.ref && active === part.ref && "bg-blue-solid text-white",
        part.ref &&
          changed.includes(part.ref) &&
          active !== part.ref &&
          "underline decoration-blue decoration-dashed underline-offset-4"
      )}
    >
      {part.text}
    </span>
  ))
}

function OperateDemo() {
  const [entries, setEntries] = React.useState<Entry[]>([])
  const [running, setRunning] = React.useState(false)
  const [changed, setChanged] = React.useState<string[]>([])
  const [active, setActive] = React.useState<string | null>(null)
  const [form, setForm] = React.useState(0)
  const formRef = React.useRef<HTMLDivElement | null>(null)
  const timers = React.useRef<number[]>([])
  const log = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => () => timers.current.forEach(clearTimeout), [])
  React.useEffect(() => {
    const element = log.current
    if (element) {
      element.scrollTop = element.scrollHeight
    }
  }, [entries])

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      timers.current.push(window.setTimeout(resolve, ms))
    })

  const sent = entries.length > 0
  const last = entries[entries.length - 1]
  const status = !last
    ? "Press Send and watch the form"
    : last.type === "user"
      ? "Reading the page"
      : last.type === "call"
        ? "agent.snapshot()"
        : last.type === "act"
          ? `agent.act(${last.ref})`
          : "Done. Four settings changed"

  const send = async () => {
    const scope = formRef.current
    if (!agent || !scope || running || sent) {
      return
    }
    setRunning(true)
    setEntries([{ type: "user" }])
    await wait(600)

    const initialControls = readControls(scope)
    const snapshotLines = fieldOrder
      .map((field) => {
        const node = initialControls.get(field)
        return node ? `${node.component} "${field}" ${stateOf(node)}` : null
      })
      .filter((line): line is string => line !== null)

    setEntries((current) => [
      ...current,
      {
        type: "call",
        code: "snapshot()",
        lines: snapshotLines,
      },
    ])
    await wait(900)

    const planSteps: Array<{
      field: string
      actionName: string
      args: readonly unknown[]
    }> = [
      { field: "Region", actionName: "select", args: ["asia-pacific"] },
      { field: "Plan", actionName: "select", args: ["pro"] },
      { field: "Instances", actionName: "setValue", args: [3] },
      { field: "Preview deployments", actionName: "setChecked", args: [true] },
    ]

    for (const step of planSteps) {
      const currentControls = readControls(scope)
      const node = currentControls.get(step.field)
      setActive(step.field)
      setEntries((current) => [
        ...current,
        {
          type: "act",
          ref: step.field,
          code: `act({ target: "${step.field}", kind: "invoke", action: "${step.actionName}", args: ${JSON.stringify(step.args)} })`,
          lines: [],
        },
      ])
      await wait(650)

      if (node) {
        const actionPayload: AgentAction = {
          ref: node.ref,
          kind: "invoke",
          action: step.actionName,
          args: step.args,
        }
        const result = await agent.act(actionPayload)
        // Allow React microtask/frame commit so post-state reflects live DOM
        await new Promise<void>((resolve) =>
          window.requestAnimationFrame(() => resolve())
        )
        const afterControls = readControls(scope)
        const afterNode = afterControls.get(step.field)
        const changeLines =
          result.changes && result.changes.length > 0
            ? Array.from(
                new Set(
                  result.changes.map((c) =>
                    c.to !== undefined
                      ? `${c.change} → ${JSON.stringify(c.to)}`
                      : c.change
                  )
                )
              )
            : afterNode
              ? [`state → ${stateOf(afterNode)}`]
              : []

        if (result.ok) {
          setChanged((current) =>
            current.includes(step.field) ? current : [...current, step.field]
          )
        }
        setEntries((current) =>
          current.map((entry) =>
            entry.type === "act" && entry.ref === step.field
              ? { ...entry, lines: changeLines }
              : entry
          )
        )
      }
      await wait(450)
    }

    setActive(null)
    await wait(300)
    setEntries((current) => [
      ...current,
      {
        type: "note",
        text: "I moved the project to Asia Pacific, switched it to Pro, set it to 3 instances and turned on preview deployments.",
      },
    ])
    setRunning(false)
  }

  const reset = () => {
    timers.current.forEach(clearTimeout)
    setRunning(false)
    setActive(null)
    setEntries([])
    setChanged([])
    setForm((current) => current + 1)
  }

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col @max-[56rem]:border-0 @[56rem]:bg-background",
        ink
      )}
    >
      <div className="grid gap-2 @[56rem]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @[56rem]:gap-0">
        <div className="order-2 flex min-w-0 flex-col @[56rem]:order-1 @[56rem]:h-[34rem] @[56rem]:border-e @[56rem]:border-foreground">
          <div className="hidden h-[3.25rem] items-center border-b border-foreground/15 px-4 @[56rem]:flex">
            <span className={cn(label, "text-muted-foreground")}>Agent</span>
          </div>
          <div
            ref={log}
            aria-live="polite"
            className="hidden min-h-0 flex-1 flex-col overflow-y-auto p-4 [scrollbar-width:thin] @[56rem]:flex"
          >
            <div className="mt-auto flex flex-col gap-3">
              {!sent && (
                <p className="text-sm text-pretty text-muted-foreground">
                  Send the message below and watch the agent read the form and
                  fill it in.
                </p>
              )}
              {entries.map((entry, index) =>
                entry.type === "user" ? (
                  <p
                    key={index}
                    className="ms-6 bg-foreground px-3.5 py-2.5 text-[15px] leading-[1.45] text-pretty text-background"
                  >
                    <Prompt active={active} changed={changed} />
                  </p>
                ) : entry.type === "note" ? (
                  <p key={index} className="text-[15px]">
                    {entry.text}
                  </p>
                ) : (
                  <div
                    key={index}
                    className={cn(
                      "flex flex-col gap-1 border-s-2 ps-3 font-mono text-[11.5px] leading-[1.55] transition-colors duration-300",
                      entry.type === "act" && active === entry.ref
                        ? "border-blue"
                        : "border-foreground/20"
                    )}
                  >
                    <span
                      className={cn(
                        "w-fit box-decoration-clone break-words transition-colors duration-300",
                        entry.type === "act" &&
                          active === entry.ref &&
                          "bg-blue-solid text-white"
                      )}
                    >
                      <span aria-hidden="true" className="opacity-50">
                        →{" "}
                      </span>
                      agent.{entry.code}
                    </span>
                    {entry.lines.length > 0 && (
                      <span className="whitespace-pre-wrap text-muted-foreground">
                        {entry.lines.join("\n")}
                      </span>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
          <div className="@[56rem]:p-3">
            <div className="flex flex-col border border-foreground bg-foreground text-background">
              <p
                className={cn(
                  "min-h-[4.5rem] p-4 text-[15px] leading-[1.45] text-pretty",
                  sent && "@[56rem]:text-background/40"
                )}
              >
                {sent ? (
                  <>
                    <span className="hidden @[56rem]:inline">
                      Ask the agent to change something
                    </span>
                    <span className="@[56rem]:hidden">
                      <Prompt active={active} changed={changed} />
                    </span>
                  </>
                ) : (
                  <Prompt active={null} changed={[]} />
                )}
              </p>
              <div className="flex items-center justify-end gap-3 border-t border-background/25 p-2">
                <button
                  type="button"
                  onClick={sent && !running ? reset : send}
                  disabled={running}
                  className="inline-flex h-9 items-center gap-2.5 bg-blue-solid px-4 font-mono text-[12px] tracking-[0.06em] text-white uppercase transition-colors outline-none hover:bg-blue-solid-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-blue disabled:opacity-50"
                >
                  {running ? "Working" : sent ? "Reset" : "Send"}
                </button>
              </div>
            </div>
          </div>
          <p
            aria-live="polite"
            className="order-first flex h-7 items-center gap-2 font-mono text-[11px] text-muted-foreground @[56rem]:hidden"
          >
            <span aria-hidden="true">→</span>
            <span className="truncate">{status}</span>
          </p>
        </div>
        <div className="order-1 flex min-w-0 items-center justify-center @[36rem]:border @[36rem]:border-foreground @[36rem]:bg-background @[36rem]:bg-[radial-gradient(circle,color-mix(in_oklab,var(--foreground)_4.5%,transparent)_1px,transparent_1.5px)] @[36rem]:bg-size-[16px_16px] @[36rem]:p-10 @[56rem]:order-2 @[56rem]:border-0">
          <Settings
            key={form}
            formRef={formRef}
            changed={changed}
            active={active}
          />
        </div>
      </div>
    </div>
  )
}

export { OperateDemo }

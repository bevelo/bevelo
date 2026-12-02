import * as React from "react"
import { StarIcon } from "lucide-react"
import { definePrimitive } from "@bevelo/core"
import { createParts } from "@bevelo/react/primitive"

const STAR_KEYS = ["1", "2", "3", "4", "5"] as const

type RatingOptions = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
}

type RatingState = {
  readonly value: number
  readonly focused: string
  readonly focusRequest: number
}

type RatingApi = {
  readonly rate: (value: number) => void
  readonly focusAndRate: (value: number) => void
}

function nextStarKey(current: string, key: string, rtl: boolean): string | undefined {
  const idx = Math.max(0, STAR_KEYS.indexOf(current as (typeof STAR_KEYS)[number]))
  const forward = rtl ? "ArrowLeft" : "ArrowRight"
  const backward = rtl ? "ArrowRight" : "ArrowLeft"
  if (key === forward || key === "ArrowDown") {
    return STAR_KEYS[(idx + 1) % STAR_KEYS.length]
  }
  if (key === backward || key === "ArrowUp") {
    return STAR_KEYS[(idx - 1 + STAR_KEYS.length) % STAR_KEYS.length]
  }
  if (key === "Home") return STAR_KEYS[0]
  if (key === "End") return STAR_KEYS[STAR_KEYS.length - 1]
  return undefined
}

const rating = definePrimitive<RatingOptions, RatingState, RatingApi>({
  name: "rating",
  options: {
    value: "number",
    defaultValue: "number",
    onValueChange: "callback",
  },
  controlled: ["value"],
  state: (options) => {
    const initial = options.value ?? options.defaultValue ?? 0
    return {
      value: initial,
      focused: initial > 0 ? String(initial) : "1",
      focusRequest: 0,
    }
  },
  sync: (options) =>
    options.value === undefined
      ? {}
      : {
          value: options.value,
          focused: options.value > 0 ? String(options.value) : "1",
        },
  api: ({ get, set, emit }) => ({
    rate: (next) => {
      set({ value: next, focused: String(next) })
      emit("onValueChange", next)
    },
    focusAndRate: (next) => {
      set({
        value: next,
        focused: String(next),
        focusRequest: get().focusRequest + 1,
      })
      emit("onValueChange", next)
    },
  }),
  slots: () => ({
    root: {
      tag: "div",
      role: "radiogroup",
      attrs: () => ({
        role: "radiogroup",
        "data-slot": "rating",
      }),
      bind: (el, ctx) => {
        let lastRequest = ctx.get().focusRequest
        const sync = (): void => {
          const state = ctx.get()
          if (state.focusRequest === lastRequest || !el.isConnected) return
          const target = el.querySelector<HTMLElement>(
            `[role="radio"][data-value="${state.focused}"]`
          )
          if (target) {
            lastRequest = state.focusRequest
            target.focus()
          }
        }
        const offSub = ctx.subscribe(sync)
        const offCommit = ctx.onCommit?.(sync)
        return () => {
          offSub()
          offCommit?.()
        }
      },
    },
    star: {
      tag: "button",
      attrs: (state, _options, address) => {
        const key = address.scope ?? "1"
        const n = Number(key)
        const tabKey = state.value > 0 ? String(state.value) : "1"
        return {
          type: "button",
          role: "radio",
          "data-slot": "rating-star",
          "data-value": key,
          "aria-checked": n === state.value ? "true" : "false",
          tabindex: key === tabKey ? 0 : -1,
          "data-filled": n <= state.value ? "" : undefined,
        }
      },
      press: (ctx, _event, address) => {
        if (address.scope) {
          ctx.api.rate(Number(address.scope))
        }
      },
      on: (state, _options, ctx, address) => ({
        keydown: (event) => {
          const kb = event as KeyboardEvent
          const modified = kb.ctrlKey || kb.metaKey || kb.altKey
          if (!modified && STAR_KEYS.includes(kb.key as (typeof STAR_KEYS)[number])) {
            kb.preventDefault()
            ctx.api.focusAndRate(Number(kb.key))
            return
          }
          const targetEl =
            kb.currentTarget instanceof Element ? kb.currentTarget : null
          const rtl =
            targetEl?.closest("[dir]")?.getAttribute("dir")?.toLowerCase() ===
            "rtl"
          const current = address.scope ?? state.focused
          const next = nextStarKey(current, kb.key, rtl)
          if (next === undefined) return
          kb.preventDefault()
          ctx.api.focusAndRate(Number(next))
        },
      }),
    },
  }),
})

const parts = createParts(rating, { root: "div", star: "button" })

const Rating = parts.Root

const RatingStar = parts.Star

function Example() {
  const [value, setValue] = React.useState(3)
  return (
    <div data-slot="stack">
      <div data-slot="rating-readout">
        <output
          data-slot="rating-value"
          data-value
          aria-label="Rating out of 5"
        >
          {value}
        </output>
        <span data-slot="hint">out of 5</span>
      </div>
      <Rating value={value} onValueChange={setValue} aria-label="Rating">
        {Array.from({ length: 5 }, (_, index) => (
          <RatingStar
            key={index}
            scope={String(index + 1)}
            aria-label={`${index + 1} ${index === 0 ? "star" : "stars"}`}
          >
            <StarIcon aria-hidden="true" />
          </RatingStar>
        ))}
      </Rating>
    </div>
  )
}

export { Example, rating }

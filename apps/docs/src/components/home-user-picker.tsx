"use client"

import {
  bindAnchoredPanel,
  bindAnchoredTrigger,
  bindListbox,
  definePrimitive,
  type AttrValue,
} from "@bevelo/core"
import { createParts } from "@bevelo/react/primitive"
import { createElement, type ComponentPropsWithoutRef } from "react"

type UserPickerOptions = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  value?: string[]
  defaultValue?: string[]
  onValueChange?: (value: string[]) => void
}

type UserPickerState = {
  open: boolean
  value: string[]
}

type UserPickerApi = {
  isOpen(): boolean
  open(): void
  close(): void
  toggle(): void
  pick(value: string): void
  dismiss(): boolean
}

const triggerRegistry = new WeakMap<object, HTMLElement>()

const userPicker = definePrimitive<
  UserPickerOptions,
  UserPickerState,
  UserPickerApi
>({
  name: "user-picker",
  defaults: { defaultOpen: false, defaultValue: [] },
  optionNames: [
    "open",
    "defaultOpen",
    "onOpenChange",
    "value",
    "defaultValue",
    "onValueChange",
  ],
  controlled: ["open", "value"],
  state: (options) => ({
    open: options.open ?? options.defaultOpen ?? false,
    value: options.value ?? options.defaultValue ?? [],
  }),
  api: ({ get, set, emit }) => {
    const open = () => {
      if (get().open) return
      set({ open: true })
      emit("onOpenChange", true)
    }
    const close = () => {
      if (!get().open) return
      set({ open: false })
      emit("onOpenChange", false)
    }
    const toggle = () => {
      if (get().open) close()
      else open()
    }
    const pick = (next: string) => {
      const wasOpen = get().open
      set({ value: [next], open: false })
      emit("onValueChange", [next])
      if (wasOpen) emit("onOpenChange", false)
    }
    const dismiss = () => {
      if (!get().open) return false
      close()
      return true
    }
    return {
      isOpen: () => get().open,
      open,
      close,
      toggle,
      pick,
      dismiss,
    }
  },
  slots: () => ({
    root: {
      tag: "div",
      attrs: (state): Record<string, AttrValue> => ({
        "data-slot": "user-picker",
        "data-state": state.open ? "open" : "closed",
      }),
    },
    trigger: {
      tag: "button",
      attrs: (state): Record<string, AttrValue> => ({
        type: "button",
        "aria-haspopup": "listbox",
        "aria-expanded": state.open ? "true" : "false",
        "data-state": state.open ? "open" : "closed",
      }),
      press: ({ api }) => api.toggle(),
      on: (_state, _options, ctx) => ({
        keydown: (event) => {
          const key = (event as KeyboardEvent).key
          if ((key === "ArrowDown" || key === "ArrowUp") && !ctx.api.isOpen()) {
            event.preventDefault()
            ctx.api.open()
          }
        },
      }),
      bind: (el, ctx) => {
        triggerRegistry.set(ctx.api as object, el)
        const releaseTrigger = bindAnchoredTrigger(el, ctx)
        return () => {
          if (triggerRegistry.get(ctx.api as object) === el) {
            triggerRegistry.delete(ctx.api as object)
          }
          releaseTrigger()
        }
      },
    },
    content: {
      tag: "div",
      role: "listbox",
      portal: true,
      when: (state) => state.open,
      attrs: (state): Record<string, AttrValue> => ({
        "data-state": state.open ? "open" : "closed",
      }),
      bind: (el, ctx) => {
        const listbox = bindListbox(el, {
          value: () => ctx.get().value[0],
          onChange: (next) => {
            if (typeof next === "string") ctx.api.pick(next)
          },
        })
        const syncAnchorWidth = () => {
          const anchor = triggerRegistry.get(ctx.api as object)
          if (anchor) {
            el.style.setProperty(
              "--anchor-width",
              `${anchor.getBoundingClientRect().width}px`
            )
          }
          listbox.refresh()
        }
        syncAnchorWidth()
        const releasePanel = bindAnchoredPanel(el, ctx, {
          placement: "bottom-start",
          focusOnOpen: true,
          dismiss: () => ctx.api.dismiss(),
        })
        if (ctx.api.isOpen()) {
          const active = ctx.get().value[0] ?? listbox.firstEnabled()
          if (active !== undefined) {
            listbox.setActive(active)
          }
        }
        const offCommit = ctx.onCommit?.(syncAnchorWidth)
        const offSub = ctx.subscribe(syncAnchorWidth)
        return () => {
          offCommit?.()
          offSub()
          releasePanel()
          listbox.dispose()
        }
      },
    },
    option: {
      tag: "div",
      role: "option",
      attrs: () => ({}),
    },
  }),
})

const {
  Root: UserPicker,
  Trigger: UserPickerTrigger,
  Content: UserPickerContent,
  Option: UserPickerOptionPart,
} = createParts(userPicker, {
  trigger: "button",
  content: { tag: "div", portal: true },
  option: "div",
})

function UserPickerOption({
  value,
  ...props
}: ComponentPropsWithoutRef<"div"> & { value: string }) {
  return createElement(UserPickerOptionPart, {
    ...props,
    "data-value": value,
  })
}

export {
  UserPicker,
  UserPickerContent,
  UserPickerOption,
  UserPickerTrigger,
  userPicker,
}

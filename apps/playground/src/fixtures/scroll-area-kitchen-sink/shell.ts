// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import type { ScrollAreaController } from "@bevelo/react/scroll-area";
import "./styles.css"
import * as classes from "./classes"
import {
  addMessage,
  chipsOf,
  streamInto,
  variants,
  type Variant,
} from "./variants"

type Env = {
  log: (message: string) => void
  // Buttons below the stage, like a controller's methods.
  controls: (buttons: [string, () => unknown][]) => void
}

// The viewport's classes for a variant: snapping and smooth scrolling are on the viewport.
function viewportClass(variant: Variant) {
  return [
    classes.viewport,
    variant.content === "snap" && "snap-y snap-mandatory",
    variant.smooth && "scroll-smooth",
  ]
    .filter(Boolean)
    .join(" ")
}

function rootClass(variant: Variant) {
  return variant.place === "max-height"
    ? classes.root.replace("h-48", "max-h-48")
    : classes.root
}

// Fades over the edges, as tall as the content reaching past each one, up to
// 1.5rem. The variables don't inherit, so each fade takes its own from the root.
const fadeTop = `${classes.fade} top-0 bg-linear-to-b`
const fadeBottom = `${classes.fade} bottom-0 bg-linear-to-t`
const fadeTopStyle =
  "opacity:1;--scroll-area-overflow-y-start:inherit;height:min(1.5rem,var(--scroll-area-overflow-y-start))"
const fadeBottomStyle =
  "opacity:1;--scroll-area-overflow-y-end:inherit;height:min(1.5rem,var(--scroll-area-overflow-y-end))"

// Buttons that grow a chat's content, and a controller's methods.
function variantControls(
  variant: Variant,
  content: HTMLElement,
  controller: ScrollAreaController,
  env: Env
) {
  const list: [string, () => unknown][] = []
  if (variant.content === "chat") {
    list.push(
      ["stream", () => streamInto(content)],
      ["add message", () => addMessage(content)]
    )
  }
  if (variant.controller) {
    list.push(
      ["scrollToStart()", () => controller.scrollToStart()],
      ["scrollToEnd()", () => controller.scrollToEnd()],
      ["isAtEnd()", () => controller.isAtEnd()],
      ["isSticking()", () => controller.isSticking()]
    )
  }
  if (list.length) {
    env.controls(list)
  }
}

type Framework = "react" | "vue" | "web"

const frameworks: Record<Framework, string> = {
  react: "React",
  vue: "Vue",
  web: "Web Components",
}

// Builds the page in plain DOM and asks the framework to mount one variant per card.
function kitchenSink(
  root: HTMLElement,
  framework: Framework,
  mount: (slot: HTMLElement, variant: Variant, env: Env) => void
) {
  document.title = `Scroll Area kitchen sink · ${frameworks[framework]}`
  root.className =
    "min-h-screen bg-neutral-50 pb-80 font-sans text-neutral-950 antialiased"
  root.innerHTML = `
    <header class="sticky top-0 z-10 flex flex-wrap items-center gap-4 border-b border-neutral-200 bg-white/90 px-6 py-3 backdrop-blur">
      <h1 class="text-sm font-semibold">Scroll Area kitchen sink</h1>
      <nav class="flex gap-1 text-[13px]">
        ${Object.entries(frameworks)
          .map(
            ([id, label]) =>
              `<a href="?fixture=scroll-area-kitchen-sink&framework=${id}" class="rounded-md px-2.5 py-1 ${
                id === framework
                  ? "bg-neutral-950 text-white"
                  : "text-neutral-600 hover:bg-neutral-100"
              }">${label}</a>`
          )
          .join("")}
      </nav>
      <span class="ms-auto text-xs text-neutral-500">${variants.length} variants · every step is logged below</span>
    </header>
    <main class="mx-auto flex max-w-6xl flex-col gap-10 px-6 py-8"></main>
    <aside class="fixed right-4 bottom-4 z-20 flex w-96 flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-lg">
      <div class="flex items-center border-b border-neutral-200 px-3 py-2 text-xs font-medium">
        Events
        <button data-clear class="ms-auto text-neutral-500 hover:text-neutral-950">Clear</button>
      </div>
      <ol data-log class="h-56 overflow-y-auto px-3 py-2 font-mono text-[11px] leading-5 text-neutral-600"></ol>
    </aside>
  `
  const main = root.querySelector("main")!
  const logList = root.querySelector<HTMLOListElement>("[data-log]")!
  root
    .querySelector("[data-clear]")!
    .addEventListener("click", () => logList.replaceChildren())

  const sections = new Map<string, HTMLElement>()
  for (const variant of variants) {
    let grid = sections.get(variant.section)
    if (!grid) {
      const section = document.createElement("section")
      section.innerHTML = `<h2 class="mb-3 text-xs font-semibold tracking-wide text-neutral-500 uppercase">${variant.section}</h2>`
      grid = document.createElement("div")
      grid.className =
        "grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] items-start gap-3"
      section.append(grid)
      main.append(section)
      sections.set(variant.section, grid)
    }
    grid.append(card(variant, mount, logList))
  }
}

function chips(variant: Variant) {
  return Object.entries(chipsOf(variant))
    .map(
      ([key, value]) =>
        `<code class="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-600">${key}=${JSON.stringify(value)}</code>`
    )
    .join("")
}

function card(
  variant: Variant,
  mount: (slot: HTMLElement, variant: Variant, env: Env) => void,
  logList: HTMLOListElement
) {
  const el = document.createElement("article")
  el.className =
    "flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-4"
  el.dataset.variant = variant.id
  // Whether the content overflows, for the smoke spec.
  el.dataset.overflows = String(variant.content !== "short")
  el.innerHTML = `
    <div>
      <div class="text-[13px] font-medium">${variant.title}</div>
      ${variant.note ? `<p class="mt-0.5 text-xs text-neutral-500">${variant.note}</p>` : ""}
    </div>
    <div class="flex flex-wrap gap-1">${chips(variant)}</div>
    <div data-stage class="${variant.place === "scaled" ? "mb-48 w-2/3 origin-top-left scale-150" : ""}"></div>
  `
  const stage = el.querySelector<HTMLElement>("[data-stage]")!
  const slot = document.createElement("div")
  slot.className = "contents"
  if (variant.place === "rtl") {
    stage.dir = "rtl"
  }
  stage.append(slot)

  const env: Env = {
    log(message) {
      const row = document.createElement("li")
      row.innerHTML = `<span class="text-neutral-400">${new Date().toLocaleTimeString([], { hour12: false })}</span> <span class="text-neutral-950">${variant.id}</span> ${message}`
      logList.prepend(row)
    },
    // Once per card, though StrictMode runs effects twice.
    controls(list) {
      if (el.querySelector("[data-controller]")) {
        return
      }
      const buttons = document.createElement("div")
      buttons.className = "flex flex-wrap gap-2"
      for (const [label, run] of list) {
        const button = document.createElement("button")
        button.className = classes.control
        button.dataset.controller = ""
        button.textContent = label
        button.addEventListener("click", () => {
          const result = run()
          if (result !== undefined) {
            env.log(`${label} returned ${JSON.stringify(result)}`)
          }
        })
        buttons.append(button)
      }
      stage.after(buttons)
    },
  }

  mount(slot, variant, env)
  return el
}

export {
  type Env,
  fadeBottom,
  fadeBottomStyle,
  fadeTop,
  fadeTopStyle,
  kitchenSink,
  rootClass,
  variantControls,
  viewportClass,
}

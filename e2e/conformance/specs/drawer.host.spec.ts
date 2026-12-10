// What a host can do to an open drawer, and what the drawer does when the host
// refuses, resizes, moves or removes it.
import type { Page } from "playwright/test"
import { expect, test } from "../fixtures"
import type { BrowserContext } from "playwright/test"
import { drawerDialog, pointerDrag, sheetRect, touchDrag, waitForRest } from "./drawer.helpers"

const set = (page: Page, patch: Record<string, unknown>) =>
  page.evaluate((patch) => (window as any).host.set(patch), patch)
const log = (page: Page): Promise<string[]> => page.evaluate(() => [...(window as any).host.log])
const first = (page: Page) => drawerDialog(page, "First")
const shown = async (page: Page) => page.viewportSize()!.height - (await sheetRect(page, "First")).top

async function start(page: Page, patch: Record<string, unknown> = {}) {
  await page.waitForFunction(() => (window as any).host !== undefined)
  await set(page, patch)
  await page.evaluate(() => (window as any).host.open())
  await expect(first(page)).toBeVisible()
  await waitForRest(page, "First")
}
const rest = async (page: Page) => {
  await page.waitForTimeout(120)
  await waitForRest(page, "First")
}
const tall = { height: "800px", props: { snapPoints: [0.5, 0.8] } }

test("a swipe the host refuses springs back to the resting place", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, { refuseClose: true, height: "300px" })
  await pointerDrag(page, { from: "First", dy: 250 })
  await rest(page)
  expect(await log(page)).toContain("open:false:swipe")
  await expect(first(page)).toBeVisible()
  expect(Math.abs((await shown(page)) - 300)).toBeLessThan(2)
})

test("a place the host controls is not echoed back, and a move it does not take returns", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, { height: "800px", props: { snapPoints: [0.5, 0.8], snapPoint: 0.5 } })
  await set(page, { props: { snapPoints: [0.5, 0.8], snapPoint: 0.8 } })
  await rest(page)
  await expect(first(page)).toHaveAttribute("data-snap-point", "0.8")
  expect(await log(page)).toEqual([])
  await page.getByRole("button", { name: "Resize" }).press("Home")
  await rest(page)
  expect(await log(page)).toEqual(["snap:0.5:handle-key"])
  await expect(first(page)).toHaveAttribute("data-snap-point", "0.8")
  expect(Math.abs((await shown(page)) - page.viewportSize()!.height * 0.8)).toBeLessThan(2)
})

test("getSnapPoint keeps the real place after the host cancels a change", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, { ...tall, refuseSnap: true })
  await page.getByRole("button", { name: "Resize" }).press("End")
  await rest(page)
  expect(await page.evaluate(() => (window as any).host.controller.getSnapPoint())).toBe(0.5)
})

test("a place set while closed is where the drawer opens next", async ({ page, open }) => {
  await open("drawer-host")
  await page.waitForFunction(() => (window as any).host !== undefined)
  await page.evaluate(() => (window as any).host.controller.setSnapPoint(0.8))
  await start(page, tall)
  await expect(first(page)).toHaveAttribute("data-snap-point", "0.8")
})

test("resizing the window moves a fractional place", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, { height: "500px", props: { snapPoints: [0.5] } })
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 700 })
  await rest(page)
  expect(Math.abs((await shown(page)) - 350)).toBeLessThan(2)
})

test("changing the side or the points moves an open drawer", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, tall)
  await set(page, { props: { snapPoints: [0.3, 0.8] } })
  await rest(page)
  expect(Math.abs((await shown(page)) - page.viewportSize()!.height * 0.3)).toBeLessThan(2)
  await set(page, { height: "", props: { snapPoints: ["content"], side: "right" } })
  await rest(page)
  const box = await sheetRect(page, "First")
  expect(box.right).toBe(page.viewportSize()!.width)
  expect(box.top).toBe(0)
})

test("a render with equal points does not restart a motion", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, tall)
  const same = await page.evaluate(async () => {
    const panel = document.querySelector("[data-slot=drawer-content]")!
    ;(window as any).host.controller.setSnapPoint(0.8)
    await new Promise(requestAnimationFrame)
    const before = panel.getAnimations()[0]
    ;(window as any).host.set({})
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    return before !== undefined && panel.getAnimations()[0] === before
  })
  expect(same).toBe(true)
})

test("content that grows keeps the place without reporting a change", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, { height: "200px" })
  await set(page, { height: "400px" })
  await rest(page)
  expect(Math.abs((await shown(page)) - 400)).toBeLessThan(2)
  expect(await log(page)).toEqual([])
})

test("a drawer without layout opens once it has one, and does not poll", async ({ page, open }) => {
  await open("drawer-host")
  await page.waitForFunction(() => (window as any).host !== undefined)
  await page.addStyleTag({ content: "html.none .drawer { display: none }" })
  await page.evaluate(() => document.documentElement.classList.add("none"))
  await set(page, tall)
  await page.evaluate(() => (window as any).host.open())
  await page.waitForTimeout(100)
  const frames = await page.evaluate(async () => {
    const original = window.requestAnimationFrame
    let calls = 0
    window.requestAnimationFrame = (callback) => (calls++, original(callback))
    await new Promise((resolve) => setTimeout(resolve, 300))
    window.requestAnimationFrame = original
    return calls
  })
  expect(frames).toBeLessThan(5)
  await page.evaluate(() => document.documentElement.classList.remove("none"))
  await expect(first(page)).toBeVisible()
  await rest(page)
  expect(Math.abs((await shown(page)) - page.viewportSize()!.height * 0.5)).toBeLessThan(2)
})

test("removing an open drawer clears its stack marks, theme color and outlet", async ({ page, open }) => {
  await open("drawer-host")
  await page.evaluate(() => {
    const meta = document.createElement("meta")
    meta.name = "theme-color"
    meta.content = "#FFF"
    document.head.append(meta)
  })
  const theme = () => page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content)
  await start(page, { props: { themeColor: true } })
  expect(await theme()).not.toBe("#FFF")
  const outlet = page.getByTestId("outlet")
  await expect(outlet).toHaveCSS("scale", "0.9")
  await set(page, { second: true })
  await expect(page.locator(".drawer").first()).toHaveAttribute("data-nested-open", "")
  await set(page, { second: false })
  await expect(first(page)).not.toHaveAttribute("data-nested-open")
  await set(page, { mounted: false })
  expect(await theme()).toBe("#FFF")
  await expect(outlet).toHaveCSS("scale", "none")
})

test("a drawer that is not modal leaves the page usable", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, { props: { modal: false } })
  await page.getByRole("button", { name: "Page action" }).click({ timeout: 2000 })
  expect(await log(page)).toContain("page")
})

test("a slow drag short of halfway returns, unless a threshold is given", async ({ page, open }) => {
  await open("drawer-host")
  await start(page, { height: "400px" })
  await pointerDrag(page, { from: "First", dy: 120, steps: 12, interval: 40 })
  await rest(page)
  await expect(first(page)).toBeVisible()
  expect(await log(page)).toEqual([])
  await set(page, { props: { dismissThreshold: 80 } })
  await pointerDrag(page, { from: "First", dy: 120, steps: 12, interval: 40 })
  await expect(first(page)).toBeHidden()
})

test("a touch scrolls a panel that scrolls itself, and a flick back does not close it", async ({ page, open, context }) => {
  await open("drawer-host")
  await start(page, { height: "400px", lines: 60 })
  const box = await sheetRect(page, "First")
  const x = box.left + 100
  await touchDrag(page, context, { x, y: box.top + 350, dy: -300 })
  const scrolled = await first(page).evaluate((el) => el.scrollTop)
  expect(scrolled).toBeGreaterThan(200)
  await first(page).evaluate((el) => (el.scrollTop = 900))
  await touchDrag(page, context, { x, y: box.top + 60, dy: 300, steps: 3 })
  await rest(page)
  expect(await log(page)).toEqual([])
  await expect(first(page)).toBeVisible()
})

test("a tap during the opening goes on to the place it was opening to", async ({ page, open }) => {
  await open("drawer-host")
  await page.waitForFunction(() => (window as any).host !== undefined)
  await set(page, { height: "800px", props: { snapPoints: [0.2, 0.8], defaultSnapPoint: 0.8 } })
  await page.evaluate(async () => {
    ;(window as any).host.open()
    const panel = document.querySelector<HTMLElement>("[data-slot=drawer-content]")!
    while (panel.getAnimations().length === 0) await new Promise(requestAnimationFrame)
    panel.getAnimations()[0]!.currentTime = 90
    const init = { bubbles: true, pointerId: 3, isPrimary: true, pointerType: "mouse", button: 0, clientX: 50, clientY: 50 }
    panel.dispatchEvent(new PointerEvent("pointerdown", init))
    panel.dispatchEvent(new PointerEvent("pointerup", init))
  })
  await rest(page)
  await expect(first(page)).toHaveAttribute("data-snap-point", "0.8")
  expect(await log(page)).toEqual([])
})

// A touch screen, with each driver: a real finger, so the browser's own scrolling takes part.
for (const driver of ["pointer", "scroll-snap"] as const) {
  test.describe(`on a touch screen with the ${driver} driver`, () => {
    test.use({ hasTouch: true })

    const props = (more: Record<string, unknown> = {}) => ({ driver, snapPoints: [0.5, 0.8], ...more })
    const height = (page: Page) => page.viewportSize()!.height
    const at = async (page: Page, part: number) =>
      expect.poll(async () => Math.abs((await shown(page)) - height(page) * part)).toBeLessThan(2)
    const swipe = async (page: Page, context: BrowserContext, dy: number, hold = 200) => {
      const { top } = await sheetRect(page, "First")
      await touchDrag(page, context, { x: 200, y: top + 30, dy, hold })
    }
    const begin = async (page: Page, patch: Record<string, unknown> = {}) => {
      await start(page, { height: "800px", props: props(), ...patch })
      await expect(first(page)).toHaveAttribute("data-driver", driver)
    }

    test("the handle, the controller and a swipe move it and report why", async ({ page, open, context }) => {
      await open("drawer-host")
      await begin(page)
      await page.getByRole("button", { name: "Resize" }).press("End")
      await at(page, 0.8)
      await page.evaluate(() => (window as any).host.controller.setSnapPoint(0.5))
      await at(page, 0.5)
      await swipe(page, context, -height(page) * 0.25)
      await at(page, 0.8)
      await expect.poll(() => log(page)).toEqual(["snap:0.8:handle-key", "snap:0.5:imperative", "snap:0.8:swipe"])
      await expect(first(page)).not.toHaveAttribute("data-dragging")
    })

    test("a swipe to a place the host cancels or does not take returns", async ({ page, open, context }) => {
      await open("drawer-host")
      await begin(page, { refuseSnap: true })
      await swipe(page, context, -height(page) * 0.25)
      await expect.poll(() => log(page)).toEqual(["snap:0.8:swipe"])
      await at(page, 0.5)
      await set(page, { refuseSnap: false, props: props({ snapPoint: 0.5 }) })
      await swipe(page, context, -height(page) * 0.25)
      await expect.poll(() => log(page)).toEqual(["snap:0.8:swipe", "snap:0.8:swipe"])
      await at(page, 0.5)
      await expect(first(page)).toHaveAttribute("data-snap-point", "0.5")
    })

    test("a swipe closes it, and one the host refuses springs back", async ({ page, open, context }) => {
      await open("drawer-host")
      await begin(page, { refuseClose: true })
      await swipe(page, context, height(page) * 0.4)
      await expect.poll(() => log(page)).toEqual(["open:false:swipe"])
      await at(page, 0.5)
      await set(page, { refuseClose: false })
      await swipe(page, context, height(page) * 0.4)
      await expect(first(page)).toBeHidden()
    })

    test("a swipe on a drawer that can't be dismissed reports one attempt and returns", async ({ page, open, context }) => {
      await open("drawer-host")
      await begin(page, { props: props({ dismissible: false }) })
      await swipe(page, context, height(page) * 0.4)
      await expect.poll(() => log(page)).toEqual(["attempt:swipe"])
      await at(page, 0.5)
      expect(await log(page)).toEqual(["attempt:swipe"])
    })

    test("with swipeToDismiss off a swipe down returns and reports nothing", async ({ page, open, context }) => {
      await open("drawer-host")
      await begin(page, { props: props({ swipeToDismiss: false }) })
      await swipe(page, context, height(page) * 0.4)
      await page.waitForTimeout(300)
      await at(page, 0.5)
      expect(await log(page)).toEqual([])
    })

    test("a panel that scrolls itself scrolls at its largest place", async ({ page, open, context }) => {
      await open("drawer-host")
      await begin(page, { height: "500px", lines: 60, props: props({ snapPoints: ["content"] }) })
      const { top } = await sheetRect(page, "First")
      await touchDrag(page, context, { x: 200, y: top + 400, dy: -300, hold: 200 })
      expect(await first(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(200)
      expect(await log(page)).toEqual([])
    })

    test("below its largest place a push up grows it before its content scrolls", async ({ page, open, context }) => {
      await open("drawer-host")
      await begin(page, { lines: 80 })
      await swipe(page, context, -height(page) * 0.25)
      await at(page, 0.8)
      expect(await first(page).evaluate((el) => el.scrollTop)).toBe(0)
      await expect(first(page)).toHaveCSS("overflow-y", "auto")
    })

    test("a press beside it dismisses it, and it shows no scrollbar", async ({ page, open }) => {
      await open("drawer-host")
      await begin(page)
      const bar = await page.evaluate(() => {
        const viewport = document.querySelector<HTMLElement>("[data-slot=drawer-viewport]")!
        return viewport.offsetWidth - viewport.clientWidth
      })
      expect(bar).toBe(0)
      await page.touchscreen.tap(200, 60)
      await expect(first(page)).toBeHidden()
      expect(await log(page)).toEqual(["open:false:outside-press"])
    })

    test("reopening while it closes goes on from where it is", async ({ page, open }) => {
      await open("drawer-host")
      await begin(page)
      const [before, after] = await page.evaluate(async () => {
        const panel = document.querySelector("[data-slot=drawer-content]")!
        const { host } = window as any
        host.controller.close()
        for (let frame = 0; frame < 6; frame++) await new Promise(requestAnimationFrame)
        const before = panel.getBoundingClientRect().top
        host.open()
        while (!panel.hasAttribute("data-open")) await new Promise(requestAnimationFrame)
        return [before, panel.getBoundingClientRect().top]
      })
      expect(before).toBeGreaterThan(height(page) * 0.5)
      expect(Math.abs(after! - before!)).toBeLessThan(90)
      await at(page, 0.5)
    })

    test("with reduced motion it fades in place", async ({ page, open }) => {
      await page.emulateMedia({ reducedMotion: "reduce" })
      await open("drawer-host")
      await begin(page)
      const frames = await page.evaluate(async () => {
        const panel = document.querySelector<HTMLElement>("[data-slot=drawer-content]")!
        const seen: [number, number][] = []
        ;(window as any).host.controller.close()
        await new Promise(requestAnimationFrame)
        while (!panel.hidden && seen.length < 60) {
          seen.push([panel.getBoundingClientRect().top, Number(getComputedStyle(panel).opacity)])
          await new Promise(requestAnimationFrame)
        }
        return seen
      })
      const fading = frames.filter(([, opacity]) => opacity > 0 && opacity < 1)
      expect(fading.length).toBeGreaterThan(0)
      for (const [top] of fading) expect(Math.abs(top - height(page) * 0.5)).toBeLessThan(2)
    })

    test("a new window height and a new driver keep its place", async ({ page, open }) => {
      await open("drawer-host")
      await begin(page)
      await page.setViewportSize({ width: page.viewportSize()!.width, height: 700 })
      await at(page, 0.5)
      const other = driver === "pointer" ? "scroll-snap" : "pointer"
      await set(page, { props: props({ driver: other }) })
      await expect(first(page)).toHaveAttribute("data-driver", other)
      await at(page, 0.5)
      await set(page, { props: props({ driver: other, side: "right", snapPoints: ["content"] }) })
      await expect(first(page)).toHaveAttribute("data-driver", "pointer")
      await expect.poll(async () => (await sheetRect(page, "First")).right).toBe(page.viewportSize()!.width)
      await expect(page.locator("[data-drawer-runway], [data-drawer-snap-marker]")).toHaveCount(0)
    })

    test("a focused field stays above the keyboard, and the panel stays there while it closes", async ({ page, open }) => {
      await page.addInitScript(() => {
        const fake = Object.assign(new EventTarget(), { width: 0, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1 })
        let covered = 0
        Object.defineProperty(fake, "height", { get: () => innerHeight - covered })
        Object.defineProperty(window, "visualViewport", { get: () => fake })
        ;(window as any).keyboard = (value: number) => ((covered = value), fake.dispatchEvent(new Event("resize")))
      })
      await open("drawer-host")
      await begin(page, { height: "500px", lines: 40, field: true, props: props({ snapPoints: ["content"] }) })
      const field = page.getByRole("textbox", { name: "Note" })
      await field.focus()
      await page.evaluate(() => (window as any).keyboard(300))
      const edge = height(page) - 300
      await expect.poll(async () => (await sheetRect(page, "First")).bottom).toBe(edge)
      const box = (await field.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual(edge)
      const jump = await page.evaluate(async () => {
        const panel = document.querySelector("[data-slot=drawer-content]")!
        const before = panel.getBoundingClientRect().top
        ;(window as any).host.controller.close()
        while (panel.hasAttribute("data-open")) await new Promise(requestAnimationFrame)
        return panel.getBoundingClientRect().top - before
      })
      expect(jump).toBeLessThan(100)
    })
  })
}

for (const [side, edge] of [["start", "right"], ["end", "left"]] as const) {
  test(`side="${side}" under a right to left trigger opens on the ${edge} and swipes back to it`, async ({ page, open }) => {
    await open("drawer-host")
    await set(page, { rtlSide: side })
    await page.getByRole("button", { name: "Open rtl" }).click()
    const panel = page.getByRole("dialog", { name: "Rtl" })
    await expect(panel).toHaveAttribute("data-side", edge)
    expect(await panel.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl")
    const width = page.viewportSize()!.width
    await expect.poll(async () => (await sheetRect(page, "Rtl"))[edge]).toBe(edge === "right" ? width : 0)
    const x = edge === "right" ? width - 250 : 250
    await page.mouse.move(x, 300)
    await page.mouse.down()
    await page.mouse.move(x + (edge === "right" ? 220 : -220), 300, { steps: 8 })
    await page.mouse.up()
    await expect(panel).toBeHidden()
    expect(await page.evaluate(() => (window as any).host.log)).toContain("rtl:false:swipe")
  })

  test(`side="${side}" on a right to left page without a trigger opens on the ${edge}`, async ({ page, open }) => {
    await open("drawer-host")
    await page.evaluate(() => (document.documentElement.dir = "rtl"))
    await set(page, { props: { side } })
    await page.evaluate(() => (window as any).host.open())
    await expect(page.getByRole("dialog", { name: "First" })).toHaveAttribute("data-side", edge)
  })
}

// What a host can do to an open drawer, and what the drawer does when the host
// refuses, resizes, moves or removes it.
import type { Page } from "playwright/test"
import { expect, test } from "../fixtures"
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

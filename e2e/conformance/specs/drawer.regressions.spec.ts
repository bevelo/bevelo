// Regression checks for sheet-mode drawers: each test pins one behaviour that
// once broke, so the fix stays fixed.
import { expect, test } from "../fixtures"
import { drawerDialog, drawerLog, drawerTrigger, openDrawer, sheetRect, touchDrag, waitForRest } from "./drawer.helpers"

const settle = (page: import("playwright/test").Page, ms = 900) => page.waitForTimeout(ms)

/** The panel's distance from the bottom edge of the viewport, rounded. */
const lift = (page: import("playwright/test").Page) =>
  drawerDialog(page).evaluate((el: HTMLElement) => Math.round(innerHeight - el.getBoundingClientRect().top))

test("a tap while the sheet is still opening settles it at its place and keeps it open", async ({ page, open }) => {
  await open("drawer", { snap: "0.5,1", scroll: "", driver: "pointer" })
  await drawerTrigger(page).click()
  await page.waitForTimeout(120)
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width / 2, height - 20)
  await page.mouse.down()
  await page.mouse.up()
  await settle(page)
  await expect(drawerDialog(page)).toBeVisible()
  expect(Math.abs((await lift(page)) - height / 2)).toBeLessThan(3)
  expect(await drawerLog(page)).not.toContain("drawer:false:swipe")
})

test("a fast swipe back over scrolled content does not close the sheet", async ({ page, open, context }) => {
  await open("drawer", { snap: "1", scroll: "", driver: "pointer" })
  await openDrawer(page)
  await waitForRest(page)
  const list = page.getByRole("list", { name: "Activity" })
  await list.evaluate((el) => (el.scrollTop = 600))
  const box = (await list.boundingBox())!
  await touchDrag(page, context, { x: box.x + 50, y: box.y + 30, dy: 120, steps: 4 })
  await settle(page)
  expect(await drawerLog(page)).not.toContain("drawer:false:swipe")
})

test("the click that ends a mouse drag is swallowed", async ({ page, open }) => {
  await open("drawer", { snap: "0.5,1", scroll: "", driver: "pointer" })
  await openDrawer(page)
  await waitForRest(page)
  await page.evaluate(() => {
    ;(window as unknown as { clicks: number }).clicks = 0
    document.querySelector("[data-slot=drawer-content]")!.addEventListener("click", () => {
      ;(window as unknown as { clicks: number }).clicks++
    })
  })
  const rect = await sheetRect(page)
  await page.mouse.move(rect.left + 100, rect.top + 30)
  await page.mouse.down()
  await page.mouse.move(rect.left + 100, rect.top + 20, { steps: 3 })
  await page.mouse.move(rect.left + 100, rect.top + 10, { steps: 3 })
  await page.waitForTimeout(150)
  await page.mouse.up()
  expect(await page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(0)
})

test("reduced motion closes in place by fading, without sliding", async ({ page, open }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open("drawer", {})
  await openDrawer(page)
  await settle(page, 400)
  const frames = await page.evaluate(async () => {
    const el = document.querySelector("[data-slot=drawer-content]") as HTMLElement
    const active = document.activeElement as HTMLElement
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    active.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
    const out: [boolean, number, string][] = []
    for (let i = 0; i < 10; i++) {
      await new Promise(requestAnimationFrame)
      const style = getComputedStyle(el)
      out.push([el.hidden, Number(Number(style.opacity).toFixed(2)), style.translate])
    }
    return out
  })
  const moving = frames.filter(([hidden]) => !hidden)
  expect(moving.length).toBeGreaterThan(2)
  for (const [, , translate] of moving) {
    expect(translate.split(" ")[0]).toBe("0px")
  }
  for (let i = 1; i < moving.length; i++) {
    expect(moving[i]![1]).toBeLessThanOrEqual(moving[i - 1]![1])
  }
})

test("the sheet's outlets move during the opening, not only at its end", async ({ page, open }) => {
  await open("drawer", { outlet: "" })
  const scales = await page.evaluate(async () => {
    const outlet = document.querySelector(".outlet") as HTMLElement
    ;([...document.querySelectorAll("button")].find((b) => b.textContent === "Move goal") as HTMLElement).click()
    const out: string[] = []
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame)
      out.push(getComputedStyle(outlet).scale)
    }
    return out
  })
  expect(new Set(scales).size).toBeGreaterThan(5)
})

test("reopening while the sheet closes continues from where it is", async ({ page, open }) => {
  await open("drawer", {})
  await openDrawer(page)
  await waitForRest(page)
  const tops = await page.evaluate(async () => {
    const el = document.querySelector("[data-slot=drawer-content]") as HTMLElement
    const drawer = (window as unknown as { drawer: { close(): void; open(): unknown } }).drawer
    const out: number[] = []
    drawer.close()
    for (let i = 0; i < 5; i++) {
      await new Promise(requestAnimationFrame)
      out.push(Math.round(el.getBoundingClientRect().top))
    }
    void drawer.open()
    for (let i = 0; i < 6; i++) {
      await new Promise(requestAnimationFrame)
      out.push(Math.round(el.getBoundingClientRect().top))
    }
    return out
  })
  const turn = tops[4]!
  expect(Math.abs(tops[5]! - turn)).toBeLessThan(30)
})

test("a snap point set after a swipe away applies again", async ({ page, open }) => {
  await open("drawer", { snap: "0.5,1", scroll: "", driver: "pointer" })
  await openDrawer(page)
  await waitForRest(page)
  const set = (point: number) =>
    page.evaluate((point) => (window as unknown as { drawer: { setSnapPoint(p: number): void } }).drawer.setSnapPoint(point), point)
  await set(1)
  await settle(page)
  await expect(drawerDialog(page)).toHaveAttribute("data-snap-point", "1")
  await page.getByRole("button", { name: "Resize" }).focus()
  await page.keyboard.press("Home")
  await settle(page)
  await expect(drawerDialog(page)).toHaveAttribute("data-snap-point", "0.5")
  await set(1)
  await settle(page)
  await expect(drawerDialog(page)).toHaveAttribute("data-snap-point", "1")
})

test("a sheet that mounts open under StrictMode rests at its snap point", async ({ page, open }) => {
  await open("drawer", { open: "", snap: "0.5,1", scroll: "", driver: "pointer" })
  await settle(page)
  const { height } = page.viewportSize()!
  const panel = page.locator("[data-slot=drawer-content]")
  await expect(panel).toHaveCSS("position", "relative")
  expect(Math.abs((await lift(page)) - height / 2)).toBeLessThan(3)
})

test("the sheet's viewport paints nothing of its own", async ({ page, open }) => {
  await open("drawer", {})
  await openDrawer(page)
  await waitForRest(page)
  const paint = await page.evaluate(() => {
    const viewport = document.querySelector("[data-slot=drawer-viewport]") as HTMLElement
    const style = getComputedStyle(viewport)
    return [style.backgroundColor, style.borderTopWidth, style.paddingTop, style.marginTop]
  })
  expect(paint).toEqual(["rgba(0, 0, 0, 0)", "0px", "0px", "0px"])
})

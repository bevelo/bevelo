// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import type { Page } from "playwright/test"
import { entered, expect, test } from "../fixtures"

// A navigation menu whose open item is bound to the app's own state: presses,
// Escape and the app opening and closing it each complete once, in order.

const trigger = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })
const completed = (page: Page) =>
  page.getByRole("status", { name: "Completed" })

const setValue = (page: Page, value: string | null) =>
  page.evaluate(
    (next) =>
      (
        window as unknown as {
          setNavigationMenuValue: (value: string | null) => void
        }
      ).setNavigationMenuValue(next),
    value
  )

async function press(page: Page, name: string) {
  await trigger(page, name).focus()
  await page.keyboard.press("Enter")
}

for (const layout of ["viewport", "none"]) {
  test(`each open and close completes once, in order (${layout === "none" ? "no viewport" : "viewport"})`, async ({
    page,
    open,
  }) => {
    await open(
      "navigation-menu-bound",
      layout === "none" ? { viewport: "none" } : {}
    )
    await press(page, "Products")
    await expect(completed(page)).toHaveText("true")
    await press(page, "Resources")
    await expect(trigger(page, "Resources")).toHaveAttribute(
      "aria-expanded",
      "true"
    )
    await press(page, "Resources")
    await expect(completed(page)).toHaveText("true,false")
    await press(page, "Products")
    await expect(completed(page)).toHaveText("true,false,true")
    await page.keyboard.press("Escape")
    await expect(completed(page)).toHaveText("true,false,true,false")
    await setValue(page, "resources")
    await expect(completed(page)).toHaveText("true,false,true,false,true")
    await expect(trigger(page, "Resources")).toHaveAttribute(
      "aria-expanded",
      "true"
    )
    await setValue(page, null)
    await expect(completed(page)).toHaveText("true,false,true,false,true,false")
  })

  test(`a close completes once its exit has played (${layout === "none" ? "no viewport" : "viewport"})`, async ({
    page,
    open,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await open("navigation-menu-bound", {
      animate: "",
      ...(layout === "none" && { viewport: "none" }),
    })
    await press(page, "Products")
    await expect(completed(page)).toHaveText("true")
    await entered(page)
    const exit = await completed(page).evaluateHandle((output) => {
      const seen = { exited: false, leftWhenCompleted: -1 }
      const shown = () =>
        [...document.querySelectorAll("[data-ending-style]")].filter((el) =>
          el.checkVisibility()
        ).length
      const tick = () => {
        if (shown() > 0) seen.exited = true
        if (seen.leftWhenCompleted < 0) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      new MutationObserver(() => {
        seen.leftWhenCompleted = shown()
      }).observe(output, {
        childList: true,
        characterData: true,
        subtree: true,
      })
      return seen
    })
    await page.keyboard.press("Escape")
    await expect(completed(page)).toHaveText("true,false")
    expect(await exit.jsonValue()).toEqual({
      exited: true,
      leftWhenCompleted: 0,
    })
  })
}

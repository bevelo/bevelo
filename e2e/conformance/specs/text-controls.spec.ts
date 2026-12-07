import type { Page } from "playwright/test"
import { expect, test } from "../fixtures"
import { textControlNames } from "../fixtures/text-controls"

// A control whose text the page holds gets each keystroke back as a value. That
// round trip never moves the caret or interrupts an input method.

const control = (page: Page, name: string) =>
  page.locator(`:is(input, textarea)[aria-label="${name}"]`)

for (const name of textControlNames) {
  test.describe(name, () => {
    test.beforeEach(async ({ open }) => {
      await open("text-controls", name === "Palette" ? { palette: "" } : {})
    })

    test("typing in the middle keeps the caret there", async ({ page }) => {
      const field = control(page, name)
      await field.pressSequentially("abcd")
      await field.press("ArrowLeft")
      await field.press("ArrowLeft")
      await page.keyboard.type("XY")
      await expect(field).toHaveValue("abXYcd")
    })

    test("an input method composes without interruption", async ({
      page,
      browserName,
    }) => {
      test.skip(
        browserName !== "chromium",
        "Composition is driven through the Chrome DevTools Protocol."
      )
      const field = control(page, name)
      await field.focus()
      const cdp = await page.context().newCDPSession(page)
      for (const text of ["n", "ni", "nih", "niha", "nihao"]) {
        await cdp.send("Input.imeSetComposition", {
          text,
          selectionStart: text.length,
          selectionEnd: text.length,
        })
      }
      await expect(field).toHaveValue("nihao")
      await cdp.send("Input.insertText", { text: "你好" })
      await expect(field).toHaveValue("你好")
    })
  })
}

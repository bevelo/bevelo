// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { expect, test } from "../fixtures"
import { amount, quantity } from "./number-input.helpers"

const needsTextbox =
  "Bevelo's NumberInput control is role=spinbutton with aria-valuenow, not a plain textbox, and it has no onCommit, wheel, required, smallStep or Field name, and no scrub area controller or pointer lock."

// Right to left, numbers keep their keys: Up increases, Down decreases.

test("ArrowUp increases it and ArrowDown decreases it", async ({
  page,
  open,
}) => {
  test.fixme(true, needsTextbox)
  await open("number-input", { dir: "rtl" })
  await quantity(page).focus()
  await page.keyboard.press("ArrowUp")
  await expect(quantity(page)).toHaveValue("2")
  await page.keyboard.press("ArrowDown")
  await expect(quantity(page)).toHaveValue("1")
})

test("formatted values read the same right to left", async ({ page, open }) => {
  test.fixme(true, needsTextbox)
  await open("number-input", { dir: "rtl" })
  await expect(amount(page)).toHaveValue("$1,234.50")
})

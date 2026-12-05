// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "../fixtures"
import { maximum, minimum, volume } from "./slider.helpers"

const needsRedesign =
  "Bevelo's Slider is one thumb whose control carries role=slider and aria-valuenow. It has no native range input in each thumb, no range thumbs, and no largeStep, format, locale or commit callback."

async function axeViolations(page: import("playwright/test").Page) {
  // Page structure rules are about the fixture page, not the components.
  const results = await new AxeBuilder({ page })
    .disableRules(["region", "landmark-one-main", "page-has-heading-one"])
    .analyze()
  return results.violations.map(
    (violation) => `${violation.id}: ${violation.help}`
  )
}

test("no axe violations at first", async ({ page, open }) => {
  await open("slider")
  await expect(volume(page)).toBeVisible()
  expect(await axeViolations(page)).toEqual([])
})

test("no axe violations when vertical", async ({ page, open }) => {
  await open("slider", { orientation: "vertical" })
  await expect(volume(page)).toBeVisible()
  expect(await axeViolations(page)).toEqual([])
})

test("no axe violations when disabled", async ({ page, open }) => {
  await open("slider", { disabled: "" })
  await expect(volume(page)).toBeDisabled()
  expect(await axeViolations(page)).toEqual([])
})

test("a single thumb is named by its field's label", async ({ page, open }) => {
  await open("slider")
  await expect(volume(page)).toHaveAccessibleName("Volume")
  await expect(volume(page)).toHaveAccessibleDescription(
    "How loud the room is."
  )
})

test("range thumbs have their own names, in a group named by the label", async ({
  page,
  open,
}) => {
  test.fixme(true, needsRedesign)
  await open("slider")
  await expect(minimum(page)).toBeVisible()
  await expect(maximum(page)).toBeVisible()
  await expect(page.getByRole("group", { name: "Price" })).toBeVisible()
})

test("the accessibility tree", async ({ page, open }) => {
  test.fixme(true, needsRedesign)
  await open("slider")
  await expect(page.getByRole("group").filter({ has: volume(page) }))
    .toMatchAriaSnapshot(`
    - group:
      - status: "50"
      - slider "Volume": "50"
  `)
  await expect(page.getByRole("group", { name: "Price" })).toMatchAriaSnapshot(`
    - group "Price":
      - status: 20 – 80
      - slider "Minimum price": "20"
      - slider "Maximum price": "80"
  `)
})

test("checkPattern finds no problems with the slider pattern", async () => {
  test.fixme(
    true,
    "Bevelo's `checkPattern` in @bevelo/testing runs a list of steps against a pattern, and the conformance fixtures have no page-level `patternProblems` helper."
  )
})

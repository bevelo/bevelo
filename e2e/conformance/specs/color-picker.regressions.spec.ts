import type { Page } from "playwright/test"
import { expect, test } from "../fixtures"

// Behaviour the colour space, gamut, read-only and channel options add. The
// picker's own cases are in color-picker.spec.ts.

const picker = (page: Page) => page.getByRole("group", { name: "Brand color" })
const area = (page: Page) => page.locator('[data-slot="color-picker-area"]')
const input = (page: Page) => page.getByRole("textbox", { name: "Color value" })
const slider = (page: Page, name: string) =>
  page.getByRole("slider", { name, exact: true })
const hueTrack = (page: Page) =>
  page.locator('[data-slot="color-picker-slider"][data-channel="hue"]')

test.describe("channels", () => {
  test("a slider thumb inside the alpha track reads the alpha channel", async ({
    page,
    open,
  }) => {
    await open("color-picker", { alphaThumb: "" })
    const thumb = page.locator('[data-part="slider-thumb"][data-channel="alpha"]')
    await expect(thumb).toHaveCount(1)
    await expect(thumb).toHaveAttribute("data-percent", "100")
  })

  test("an area with named channels takes their names and their ranges", async ({
    page,
    open,
  }) => {
    await open("color-picker", { space: "oklch", x: "lightness", y: "chroma" })
    const thumb = page.getByRole("slider", { name: "Lightness and chroma" })
    await expect(thumb).toBeVisible()
    await expect(thumb).toHaveAttribute("aria-valuemax", "1")
  })

  test("a vertical track takes arrow keys and reports its orientation", async ({
    page,
    open,
  }) => {
    await open("color-picker", { vertical: "" })
    await expect(hueTrack(page)).toHaveAttribute("aria-orientation", "vertical")
    await slider(page, "Hue").focus()
    await page.keyboard.press("ArrowUp")
    await expect(slider(page, "Hue")).toHaveAttribute("aria-valuenow", "218")
  })
})

test.describe("read-only", () => {
  test("a press on the area changes nothing, and the parts say they are read-only", async ({
    page,
    open,
  }) => {
    await open("color-picker", { readonly: "" })
    const box = (await area(page).boundingBox())!
    await page.mouse.click(box.x + 1, box.y + 1)
    await expect(input(page)).toHaveValue("#3b82f6")
    await expect(picker(page)).toHaveAttribute("data-readonly", "")
    await expect(slider(page, "Hue")).toHaveAttribute("aria-readonly", "true")
    await expect(input(page)).toHaveAttribute("readonly", "")
  })
})

test.describe("gamut", () => {
  test("a Display P3 value is oklch() text, because a hex cannot hold it", async ({
    page,
    open,
  }) => {
    await open("color-picker", { gamut: "p3" })
    await expect(input(page)).toHaveValue(/^oklch\(/)
  })

  test("a drag to grey and back keeps the hue", async ({ page, open }) => {
    await open("color-picker")
    const box = (await area(page).boundingBox())!
    const y = box.y + box.height * 0.3
    await page.mouse.move(box.x + box.width * 0.6, y)
    await page.mouse.down()
    await page.mouse.move(box.x + 1, y, { steps: 4 })
    await expect(slider(page, "Hue")).toHaveAttribute("aria-valuenow", "217")
    await page.mouse.move(box.x + box.width * 0.6, y, { steps: 4 })
    await page.mouse.up()
    await expect(slider(page, "Hue")).toHaveAttribute("aria-valuenow", "217")
  })

  test("a drag cancelled by the host leaves no out-of-gamut mark", async ({
    page,
    open,
  }) => {
    await open("color-picker", {
      space: "oklch",
      default: "oklch(0.7 0.1 150)",
      cancel: "",
    })
    const box = (await area(page).boundingBox())!
    const y = box.y + box.height * 0.3
    await page.mouse.move(box.x + box.width / 4, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 2, y, { steps: 3 })
    await expect(picker(page)).not.toHaveAttribute("data-out-of-gamut")
    await page.mouse.up()
    await expect(picker(page)).not.toHaveAttribute("data-out-of-gamut")
  })
})

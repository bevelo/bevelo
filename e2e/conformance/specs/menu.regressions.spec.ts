// Menu behaviour the ported specs leave open: submenus in a modal menu and in a
// sheet, presses that cross the menu, and rows rendered as links.
import { expect, lastAction, menuNamed, test } from "../fixtures"

const trigger = (page: import("playwright/test").Page) => page.getByRole("button", { name: "File" })
const row = (page: import("playwright/test").Page, name: string) => page.getByRole("menuitem", { name, exact: true })

test("a press outside an open submenu closes the whole menu and nothing else", async ({ page, open }) => {
  await open("menu")
  const after = page.getByRole("button", { name: "After" })
  await after.evaluate((el) => el.addEventListener("click", () => (el.dataset.clicked = "")))
  await trigger(page).click()
  await row(page, "Share").click()
  await expect(menuNamed(page, "Share")).toBeVisible()
  await after.click()
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(after).not.toHaveAttribute("data-clicked")
  await after.click()
  await expect(after).toHaveAttribute("data-clicked")
})

test("a submenu of a modal menu stays usable, and the page comes back after it", async ({ page, open }) => {
  await open("menu", { modal: "true" })
  await trigger(page).click()
  await row(page, "Share").click()
  await row(page, "Copy link").click()
  expect(await lastAction(page)).toBe("link")
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(trigger(page)).toBeFocused()
  expect(await page.evaluate(() => document.querySelectorAll("[inert]").length)).toBe(0)
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("")
})

test("choosing in a submenu returns focus to the trigger", async ({ page, open }) => {
  await open("menu")
  await trigger(page).click()
  await row(page, "Share").click()
  await row(page, "Copy link").click()
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(trigger(page)).toBeFocused()
})

test("a menu opened by a press returns focus to its trigger", async ({ page, open }) => {
  await open("menu")
  await page.getByRole("button", { name: "Before" }).focus()
  await trigger(page).click()
  await page.keyboard.press("Escape")
  await expect(trigger(page)).toBeFocused()
})

test("a press dragged to a submenu's row and into the submenu chooses there", async ({ page, open }) => {
  await open("menu")
  const start = (await trigger(page).boundingBox())!
  await page.mouse.move(start.x + 5, start.y + 5)
  await page.mouse.down()
  const share = (await row(page, "Share").boundingBox())!
  await page.mouse.move(share.x + 20, share.y + share.height / 2, { steps: 5 })
  await expect(menuNamed(page, "Share")).toBeVisible()
  const email = (await row(page, "Email").boundingBox())!
  await page.mouse.move(email.x + 20, email.y + email.height / 2, { steps: 8 })
  await page.waitForTimeout(250)
  await page.mouse.up()
  expect(await lastAction(page)).toBe("email")
  await expect(page.getByRole("menu")).toHaveCount(0)
})

test("a press released away from the menu leaves it open", async ({ page, open }) => {
  await open("menu")
  const start = (await trigger(page).boundingBox())!
  await page.mouse.move(start.x + 5, start.y + 5)
  await page.mouse.down()
  await page.mouse.move(700, 600, { steps: 5 })
  await page.waitForTimeout(250)
  await page.mouse.up()
  await expect(menuNamed(page, "File")).toBeVisible()
  expect(await lastAction(page)).toBe("")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("menu")).toHaveCount(0)
})

test("a sheet menu covers the page, shows its submenu as a sheet and closes on a press above", async ({ page, open }) => {
  await open("menu", { presentation: "sheet" })
  await trigger(page).click()
  const { width, height } = page.viewportSize()!
  const sheet = menuNamed(page, "File")
  await expect(sheet).toHaveAttribute("data-presentation", "sheet")
  await row(page, "Share").click()
  const sub = menuNamed(page, "Share")
  await expect(sub).toHaveAttribute("data-presentation", "sheet")
  for (const panel of [sheet, sub]) {
    const box = (await panel.boundingBox())!
    expect([Math.round(box.x), Math.round(box.width), Math.round(box.y + box.height)]).toEqual([0, width, height])
  }
  await page.mouse.click(width / 2, 5)
  await expect(page.getByRole("menu")).toHaveCount(0)
  expect(await page.evaluate(() => document.querySelectorAll("[inert]").length)).toBe(0)
})

test("typing finds an item rendered as a link, and Space follows it", async ({ page, open }) => {
  await open("menu-render")
  await trigger(page).focus()
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("d")
  await expect(row(page, "Docs")).toBeFocused()
  await page.keyboard.press("Space")
  expect(await lastAction(page)).toBe("docs")
  await expect(page).toHaveURL(/#docs$/)
})

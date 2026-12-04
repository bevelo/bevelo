// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { test as base, expect, type Locator, type Page } from "playwright/test"

const test = base.extend<{
  framework: string
  // URL options every test in a project gets, like a portal container.
  fixtureOptions: Record<string, string>
  open: (fixture: string, options?: Record<string, string>) => Promise<void>
  // Presses Tab. Safari only tabs to buttons with Option held, like its default setting.
  tab: (options?: { shift?: boolean }) => Promise<void>
  // Fails the test on an error the page throws and nothing catches.
  pageErrors: string[]
}>({
  framework: ["react", { option: true }],
  fixtureOptions: [{}, { option: true }],
  open: async ({ page, framework, fixtureOptions }, use) => {
    await use(async (fixture, options = {}) => {
      const search = new URLSearchParams({
        conformance: fixture,
        framework,
        ...fixtureOptions,
        ...options,
      })
      await page.goto(`/?${search}`)
      const missing = await page.evaluate(
        () => "missingFixture" in document.body.dataset
      )
      test.skip(missing, `No ${fixture} fixture for ${framework}.`)
      await page.getByRole("button", { name: "Before" }).waitFor()
      await page.locator("body[data-mounted]").waitFor({ state: "attached" })
    })
  },
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      await use(errors)
      expect(errors, "uncaught errors in the page").toEqual([])
    },
    { auto: true },
  ],
  tab: async ({ page, browserName }, use) => {
    await use(async (options) => {
      await page.keyboard.press(tabKey(browserName, options))
    })
  },
})

/** Whether the project presents popups as sheets, like `react-sheet`. Specs that measure placement against a trigger skip there. */
const isSheet = (fixtureOptions: Record<string, string>) =>
  fixtureOptions.presentation === "sheet"

/**
 * Waits until nothing on the popup animates, like a sheet rising, for presses
 * and measurements that can't wait for a still target. Effects tied to a
 * scroll timeline follow the scroller and never finish, so they don't count.
 */
async function waitForStill(popup: Locator) {
  await expect
    .poll(() =>
      popup.evaluate((el) =>
        (el.closest('[data-slot$="-content"]') ?? el)
          .getAnimations()
          .every(
            (animation) =>
              animation.playState !== "running" ||
              animation.timeline !== document.timeline
          )
      )
    )
    .toBe(true)
}

// Menus are found by name, which their trigger provides. Submenus may be DOM
// children of their parent menu, so containment cannot identify them.
function menuNamed(page: Page, name: string) {
  return page.getByRole("menu", { name, exact: true })
}

// Swaps a list's items for the fixture's change of that name, without a press,
// which would close the list. See fixtures/items.ts.
async function changeItems(page: Page, change: string) {
  await page.evaluate(
    (detail) =>
      document.dispatchEvent(new CustomEvent("fixture-items", { detail })),
    change
  )
}

// The focused element's name as the menu specs name items: its aria-label,
// else its text without hidden parts like shortcuts.
async function focusedName(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement
    if (!el) {
      return ""
    }
    const label = el.getAttribute("aria-label")
    if (label !== null) {
      return label
    }
    const copy = el.cloneNode(true) as Element
    copy
      .querySelectorAll('[aria-hidden="true"]')
      .forEach((hidden) => hidden.remove())
    return copy.textContent?.trim() ?? ""
  })
}

// Waits until the focused element has this name.
async function expectFocus(page: Page, name: string) {
  await expect.poll(() => focusedName(page)).toBe(name)
}

async function lastAction(page: Page) {
  return page.getByRole("status", { name: "Last action" }).textContent()
}

// The key press that moves focus to the next control, for a spec that presses
// it outside the tab fixture. Safari only tabs to buttons with Option held,
// like its default setting, so WebKit gets Alt+Tab.
function tabKey(
  browserName: string,
  { shift = false }: { shift?: boolean } = {}
) {
  const modifiers = [
    browserName === "webkit" && "Alt",
    shift && "Shift",
  ].filter(Boolean)
  return [...modifiers, "Tab"].join("+")
}

export {
  changeItems,
  expect,
  expectFocus,
  focusedName,
  isSheet,
  lastAction,
  menuNamed,
  tabKey,
  test,
  waitForStill,
}

// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { test as base, expect, type Page } from "playwright/test"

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

export { expect, lastAction, tabKey, test }

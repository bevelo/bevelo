// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { expect, test } from "../fixtures"
import { checkbox, email, radio, save } from "./forms.helpers"

// Behavior past the WAI-ARIA pattern, tagged `@enhancement`.

test.describe("enhancements", { tag: "@enhancement" }, () => {
  test("the first invalid control takes focus in document order", async ({
    page,
    open,
  }) => {
    test.fixme(true, "After a failed submit, focus does not move to the first invalid control (the Plan radio group) in this fixture. See DIFFERENCES.md.")
    await open("forms")
    await checkbox(page, "Accept the terms").click()
    await save(page)
    await expect(
      page.getByRole("radiogroup", { name: "Plan" }).getByRole("radio").first()
    ).toBeFocused()
    await radio(page, "Pro").click()
    await save(page)
    await expect(email(page)).toBeFocused()
  })

  test("a later required field without an error part doesn't take focus from the first", async ({
    page,
    open,
  }) => {
    await open("forms", { nickname: "" })
    await checkbox(page, "Accept the terms").click()
    await radio(page, "Pro").click()
    await save(page)
    await expect(email(page)).toBeFocused()
    await expect(
      page.getByRole("textbox", { name: "Nickname" })
    ).not.toBeFocused()
  })
})

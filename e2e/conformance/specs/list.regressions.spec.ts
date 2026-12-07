// List behaviour the ported specs leave open: chips that share a line with a gap.
import { expect, test } from "../fixtures"

test("the chips, their gaps and the count leave the input its room", async ({ page, open }) => {
  for (const value of ["ar,au", "ar,au,at", "ar,au,at,be", "ar,au,at,be,br,ca,cl,dk,fi,fr,de,gr"]) {
    await open("combobox", { multiple: "", overflow: "", value })
    const row = page.getByRole("toolbar")
    const { content, room } = await row.evaluate((el) => ({ content: el.scrollWidth, room: el.clientWidth }))
    expect(content).toBeLessThanOrEqual(room)
  }
})

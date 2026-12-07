// Placement the ported specs leave open: popups that animate their own scale,
// and anchors the page moves.
import { expect, test } from "../fixtures"

test("a popup that scales in grows in place, wherever it is", async ({ page, open }) => {
  await open("popover")
  const drift = await page.evaluate(async () => {
    const stage = document.createElement("div")
    stage.innerHTML = `<button style="position: fixed; left: 700px; top: 400px; width: 80px; height: 30px"></button>
      <div style="position: fixed; left: 0; top: 0; width: 80px; height: 40px; transform-origin: var(--transform-origin); scale: 0.9"></div>`
    document.body.append(stage)
    const [anchor, popup] = stage.children as unknown as [HTMLElement, HTMLElement]
    const { loadCoreModule } = window as unknown as {
      loadCoreModule: (name: string) => Promise<{
        positionElement: (anchor: Element, el: HTMLElement, options: object) => { update: () => void }
      }>
    }
    const { positionElement } = await loadCoreModule("positioning")
    const binding = positionElement(anchor!, popup!, { placement: "bottom", offset: 4 })
    const centre = () => {
      const box = popup!.getBoundingClientRect()
      return { x: box.x + box.width / 2, top: box.y }
    }
    const small = centre()
    popup!.style.scale = "1"
    binding.update()
    const full = centre()
    stage.remove()
    return { small, full }
  })
  expect(drift.full.x).toBeCloseTo(740, 0)
  expect(drift.full.top).toBeCloseTo(434, 0)
  expect(drift.small.x).toBeCloseTo(drift.full.x, 0)
  expect(drift.small.top).toBeCloseTo(drift.full.top, 0)
})

test("a popup follows a trigger that content above it pushes down", async ({ page, open }) => {
  await open("popover")
  const trigger = page.locator("[aria-haspopup=dialog]").first()
  await trigger.click()
  const popup = page.getByRole("dialog").first()
  await expect(popup).toBeVisible()
  const gap = async () => {
    const [from, to] = [(await trigger.boundingBox())!, (await popup.boundingBox())!]
    return to.y - from.y
  }
  await popup.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
  const before = await gap()
  await page.evaluate(() => {
    const block = document.createElement("div")
    block.style.height = "60px"
    document.querySelector(".fixture")!.prepend(block)
  })
  await expect.poll(async () => Math.abs((await gap()) - before)).toBeLessThan(1)
})

test("a hover card's arrow points at the middle of its link", async ({ page, open }) => {
  await open("hover-card")
  const link = page.getByRole("link", { name: "@ada" })
  await link.hover()
  const arrow = page.locator(".hover-card .arrow")
  await expect(arrow).toHaveAttribute("data-side", "bottom")
  const middle = async (locator: typeof link) => {
    const box = (await locator.boundingBox())!
    return box.x + box.width / 2
  }
  await expect.poll(async () => Math.abs((await middle(arrow)) - (await middle(link)))).toBeLessThan(2)
})

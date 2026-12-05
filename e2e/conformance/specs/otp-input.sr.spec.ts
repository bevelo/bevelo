// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { expect, test } from "../fixtures"

const needsOneTextbox =
  "Bevelo's OTP input is one input per slot, not one textbox under the slots, and it has no defaultValue, required, controller or change details."

// What a screen reader announces, recorded by a virtual screen reader that
// follows focus and the accessibility tree.

type Virtual = {
  start: (options: { container: Element }) => Promise<void>
  stop: () => Promise<void>
  spokenPhraseLog: () => Promise<string[]>
}

// The fixture's status regions add phrases that say nothing about the components.
const withoutNoise = (log: string[]) =>
  log.filter((phrase) => !phrase.startsWith("polite:"))

test("the code is announced once, as one field, not slot by slot @enhancement", async ({
  page,
  open,
  tab,
}) => {
  test.fixme(true, needsOneTextbox)
  await open("otp-input", { sr: "" })
  await page.waitForFunction(() => "virtual" in window)
  await page.evaluate(() =>
    (window as unknown as { virtual: Virtual }).virtual.start({
      container: document.body,
    })
  )
  await page.getByRole("button", { name: "Before" }).focus()
  await tab()
  await page.keyboard.type("123456")
  await tab()
  const log = await page.evaluate(() =>
    (window as unknown as { virtual: Virtual }).virtual.spokenPhraseLog()
  )
  await page.evaluate(() =>
    (window as unknown as { virtual: Virtual }).virtual.stop()
  )
  expect(withoutNoise(log)).toEqual([
    "document",
    "button, Before",
    "textbox, Verification code",
    "button, Verify",
  ])
})

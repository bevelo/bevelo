import { expect, test } from "playwright/test";

/**
 * The playground, against its built app.
 *
 * The playground exists for two things the docs cannot do: it shows the sink with
 * a live filter, and it edits a component's props from the schema and previews the
 * result. Both are proved here by their effect on the DOM, because that effect is
 * the product - a chip that only re-renders its own label, or a prop panel that
 * only updates its JSON, would be a demo that does not demo.
 */

test.describe("playground: the sink", () => {
  test("renders every tile", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("ui-next playground");
    await expect(page.locator(".pg-page h1")).toHaveText("Every family at once");

    // 115 tiles, 55 of them planned slots: the same counts the docs' #sink renders,
    // from the same module (apps/playground/src/tiles.tsx).
    await expect(page.locator(".bento .tile").first()).toBeVisible();
    expect(await page.locator(".bento .tile").count()).toBe(115);
    expect(await page.locator('.tile[data-planned="true"]').count()).toBe(55);
    await expect(page.locator(".sink-count")).toHaveText("115 tiles");
    await expect(page.locator(".sink-tally")).toContainText("55 of 115 tiles are planned");
  });

  test("the planned chip filters the grid", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".bento .tile").first()).toBeVisible();

    const plannedChip = page.locator('.sink-chips button[data-value="planned"]');
    await expect(plannedChip).toHaveAttribute("aria-pressed", "false");

    // Activate by keyboard rather than by pointer: the chip row overflows its flex
    // item at every width, so the last chips sit under the search field and a
    // mouse click lands on the field instead (measured while writing this test).
    // The control is still reachable and the filter is what is under test here.
    await plannedChip.focus();
    await page.keyboard.press("Enter");

    await expect(plannedChip).toHaveAttribute("aria-pressed", "true");
    expect(await page.locator(".bento .tile").count()).toBe(55);
    expect(await page.locator('.tile[data-planned="true"]').count()).toBe(55);
    await expect(page.locator(".sink-count")).toHaveText("55 of 115 tiles");

    // Clearing brings the whole taxonomy back.
    await page.locator(".sink-bar button", { hasText: "Clear" }).click();
    expect(await page.locator(".bento .tile").count()).toBe(115);
    await expect(plannedChip).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("playground: the prop panel", () => {
  test("toggling disabled changes the preview DOM", async ({ page }) => {
    await page.goto("/");
    await page
      .locator(".pg-nav")
      .getByRole("button", { name: "Button", exact: true })
      .click();

    await expect(page.locator(".controls h3")).toHaveText("Prop controls — Button");
    // The preview is a real component, mounted from the schema-derived draft.
    const preview = page.locator(".controls-stage button").first();
    await expect(preview).toBeEnabled();
    await expect(preview).not.toHaveAttribute("disabled", "");

    // One row per schema prop, so the disabled control is found by the prop name
    // the schema declares rather than by a hand-written selector.
    const disabledControl = page.locator('[data-prop-control="disabled"]');
    await expect(disabledControl).toHaveAttribute("type", "checkbox");
    await disabledControl.check();

    await expect(preview).toBeDisabled();
    await expect(preview).toHaveAttribute("aria-disabled", "true");
    await expect(preview).toHaveAttribute("data-state", "disabled");

    // The JSON panel is the panel's own output; it must agree with the DOM change.
    await expect(page.locator(".controls-json")).toContainText('"disabled": true');
  });
});

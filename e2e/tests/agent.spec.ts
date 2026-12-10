import type { Page } from "playwright/test";
import { expect, test } from "./support";

/**
 * The agent surface (`@bevelo/core/agent`) driving real fixtures through `window.bevelo`,
 * the way an outside model does: `act` answers after the adapter commits, so its
 * `changes` hold what React, Vue, Solid and Svelte actually rendered, and the outline
 * carries the text a model reads.
 */

const ADAPTERS = ["react", "vue", "solid", "svelte"] as const;

interface Change {
  readonly role: string;
  readonly name: string;
  readonly change: string;
  readonly from?: string | boolean;
  readonly to?: string | boolean;
  readonly text?: string;
}

interface Result {
  readonly ok: boolean;
  readonly reason?: string;
  readonly confirm?: string;
  readonly value?: string;
  readonly changes?: readonly Change[];
}

async function openAgent(page: Page, fixture: string, adapter: string): Promise<void> {
  await page.goto(`/?fixture=${fixture}&framework=${adapter}&agent`);
  await expect(page.locator("body")).toHaveAttribute("data-mounted", "", { timeout: 15_000 });
  await page.waitForFunction(() => "bevelo" in window);
}

const act = (page: Page, action: Record<string, unknown>): Promise<Result> =>
  page.evaluate((step) => (window as unknown as { bevelo: { act(step: unknown): Promise<Result> } }).bevelo.act(step), action);

const outline = async (page: Page): Promise<string> =>
  page.evaluate(() =>
    (window as unknown as { bevelo: { snapshot(): { outline: string[] } } }).bevelo.snapshot().outline.join("\n"),
  );

for (const adapter of ADAPTERS) {
  test.describe(`agent surface (${adapter})`, () => {
    test("tree: invoke toggle reports the expanded folder and the row it revealed", async ({ page }) => {
      await openAgent(page, "tree", adapter);
      expect(await outline(page)).toContain('paragraph "" text="selected: readme.md"');
      expect(await outline(page)).toMatch(/tree "Project files" \[tree\] actions=toggle\(id: string\)/u);
      const result = await act(page, { kind: "invoke", target: "tree", action: "toggle", args: ["docs"] });
      expect(result.ok).toBe(true);
      expect(result.changes).toContainEqual(
        expect.objectContaining({ role: "treeitem", name: "docs", change: "expanded", from: false, to: true }),
      );
      expect(result.changes).toContainEqual(
        expect.objectContaining({ role: "treeitem", name: "guide.md", change: "added" }),
      );
      const unknown = await act(page, { kind: "invoke", target: "tree", action: "toggle", args: ["no-such-folder"] });
      expect(unknown).toMatchObject({ ok: false, reason: "no-effect" });
    });

    test("otp-input: the code reads the digits after setValue", async ({ page }) => {
      await openAgent(page, "otp-input", adapter);
      const result = await act(page, { kind: "invoke", target: "otp-input", action: "setValue", args: "71" });
      expect(result.ok).toBe(true);
      const text = await outline(page);
      if (adapter === "react") {
        // React's code is one text field under the slots.
        expect(result.changes).toContainEqual(expect.objectContaining({ role: "textbox", change: "value", to: "71" }));
        expect(text).toMatch(/textbox "[^"]*" \[otp-input\] value="71"/u);
      } else {
        expect(result.changes).toContainEqual(expect.objectContaining({ name: "Digit 1 of 6", change: "value", to: "7" }));
        expect(result.changes).toContainEqual(expect.objectContaining({ name: "Digit 2 of 6", change: "value", to: "1" }));
        expect(text).toContain('textbox "Digit 1 of 6" value="7"');
        expect(text).toContain('textbox "Digit 2 of 6" value="1"');
      }
      expect(text).toMatch(/\[otp-input\] value="71"/u);
      const wrong = await act(page, { kind: "invoke", target: "otp-input", action: "setValue" });
      expect(wrong).toMatchObject({ ok: false, reason: "invalid-args" });
    });

    test("alert-dialog: Delete waits for a person's approval before closing", async ({ page }) => {
      await openAgent(page, "alert-dialog", adapter);
      // React's documented default fixture is the compound basic example; the other
      // frameworks mount the decision example. Both must gate the affirmative answer,
      // but their accessible names and host logging intentionally differ.
      const shared = adapter !== "react";
      const dialogName = shared ? "Delete project" : "Delete this project?";
      const opened = await act(page, { kind: "click", target: "Delete project" });
      expect(opened.ok).toBe(true);
      expect(opened.changes).toContainEqual(
        expect.objectContaining({ role: "alertdialog", name: dialogName, change: "added" }),
      );
      const refused = await act(page, { kind: "click", target: "Delete" });
      expect(refused.ok).toBe(false);
      expect(refused.reason).toBe("confirmation-required");
      expect(refused.confirm).toContain(`Delete: ${dialogName}`);
      const confirmed = await act(page, { kind: "click", target: "Delete", confirmed: true });
      expect(confirmed.ok).toBe(true);
      expect(confirmed.changes).toContainEqual(
        expect.objectContaining({ role: "alertdialog", name: dialogName, change: "removed" }),
      );
      if (shared) {
        // The decision fixture's page behind the dialog was inert, so its log line
        // comes back with the dialog's answer in it.
        expect(confirmed.changes).toContainEqual(
          expect.objectContaining({ role: "paragraph", change: "added", text: "confirmed: the project was deleted" }),
        );
      }
    });

    test("password-input: the typed password never reaches a result or the snapshot", async ({ page }) => {
      await openAgent(page, "password-input", adapter);
      const field = await page.evaluate(
        () =>
          (window as unknown as { bevelo: { query(q: unknown): { ref: string }[] } }).bevelo.query({ kind: "textbox" })[0]
            ?.ref,
      );
      const typed = await act(page, { kind: "type", ref: field, text: "hunter22" });
      expect(typed.ok).toBe(true);
      expect(typed.value).toBe("[redacted]");
      expect(JSON.stringify(typed)).not.toContain("hunter22");
      await act(page, { kind: "click", target: "Show password" });
      await expect(page.locator("input").first()).toHaveValue("hunter22");
      const snapshot = await page.evaluate(() =>
        JSON.stringify((window as unknown as { bevelo: { snapshot(): unknown } }).bevelo.snapshot()),
      );
      expect(snapshot).not.toContain("hunter22");
      expect(snapshot).toContain("[redacted]");
    });
  });
}

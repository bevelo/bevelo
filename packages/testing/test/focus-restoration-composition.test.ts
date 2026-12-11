// Composition proof: a removable notification list with no primitive.
// The host owns rows and deletion; bindFocusRestoration owns the memory of where
// focus was and the one recovery focus() after a removal mutation.

import { bindFocusRestoration } from "@bevelo/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

async function mutations(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function renderList(count = 5) {
  const list = document.createElement("div");
  list.setAttribute("role", "list");
  document.body.append(list);
  const rows: HTMLElement[] = [];
  for (let index = 0; index < count; index += 1) {
    const row = document.createElement("button");
    row.type = "button";
    row.dataset["value"] = `row-${index}`;
    row.textContent = `Row ${index}`;
    list.append(row);
    rows.push(row);
  }
  const recovery = bindFocusRestoration(list, { itemSelector: "button" });
  return { list, rows, recovery };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("focus-restoration composition", () => {
  it("removes focus with the row and lands on the next surviving row", async () => {
    const { rows } = renderList();
    rows[2]?.focus();
    expect(document.activeElement).toBe(rows[2]);

    rows[2]?.remove();
    await mutations();
    expect(document.activeElement).toBe(rows[3]);
  });

  it("falls back to the previous surviving row when the deleted row was last", async () => {
    const { rows } = renderList();
    rows[4]?.focus();
    rows[4]?.remove();
    await mutations();
    expect(document.activeElement).toBe(rows[3]);
  });

  it("does not pull focus back after the user moved somewhere meaningful", async () => {
    const { rows } = renderList();
    const outside = document.createElement("button");
    outside.textContent = "outside";
    document.body.append(outside);
    rows[1]?.focus();
    outside.focus();

    rows[1]?.remove();
    await mutations();
    expect(document.activeElement).toBe(outside);
  });

  it("leaves focus on a non-item control inside a mixed popup", async () => {
    const { list, rows } = renderList();
    list.tabIndex = -1;
    rows[1]?.focus();
    rows[1]?.remove();
    const search = document.createElement("input");
    search.setAttribute("aria-label", "Search");
    list.append(search);
    search.focus();

    await mutations();
    expect(document.activeElement).toBe(search);
  });

  it("does not steal pre-existing input focus while rows are replaced", async () => {
    const { list, rows } = renderList();
    const search = document.createElement("input");
    search.setAttribute("aria-label", "Search");
    list.append(search);
    rows[1]?.focus();
    search.focus();
    rows[1]?.remove();

    await mutations();
    expect(document.activeElement).toBe(search);
  });

  it("wins over a same-commit remount focus on another collection row", async () => {
    const { list, rows } = renderList();
    const rememberedKey = rows[1]!.dataset["value"]!;
    rows[1]!.focus();
    const firstReplacement = rows[0]!.cloneNode(true) as HTMLElement;
    const rememberedReplacement = rows[1]!.cloneNode(true) as HTMLElement;
    list.replaceChildren(firstReplacement, rememberedReplacement);
    firstReplacement.focus();

    await mutations();
    expect(document.activeElement).toBe(rememberedReplacement);
    expect((document.activeElement as HTMLElement).dataset["value"]).toBe(rememberedKey);
  });

  it("recovery skips a disabled survivor and continues to the next focusable row", async () => {
    const { rows } = renderList();
    rows[2]?.focus();
    rows[3]?.setAttribute("aria-disabled", "true");
    rows[2]?.remove();
    await mutations();
    expect(document.activeElement).toBe(rows[4]);
  });

  it("manual restore focuses the collection container when no row survives", () => {
    const { list, rows, recovery } = renderList(1);
    list.tabIndex = -1;
    rows[0]?.focus();
    rows[0]?.remove();
    expect(recovery.restore()).toBe(true);
    expect(document.activeElement).toBe(list);
  });

  it("a second restore is a no-op once recovery landed", async () => {
    const { rows } = renderList();
    rows[1]?.focus();
    rows[1]?.remove();
    await mutations();
    expect(document.activeElement).toBe(rows[2]);
    expect(document.activeElement).not.toBe(document.body);
    rows[2]?.remove();
    await mutations();
    expect(document.activeElement).toBe(rows[3]);
  });
});

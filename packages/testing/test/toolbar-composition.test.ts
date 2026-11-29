// Composition proof: a formatting toolbar with no primitive. bindToolbar owns
// the role and one focus scope; bindToggleGroup still owns pressed semantics.

import { bindToggleGroup, bindToolbar } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

function key(target: Element, keyName: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function renderToolbar(options: { readonly disabled?: boolean; readonly orientation?: "horizontal" | "vertical" } = {}) {
  const root = document.createElement("div");
  const plain = document.createElement("button");
  plain.textContent = "plain";
  const group = document.createElement("div");
  const bold = document.createElement("button");
  bold.setAttribute("data-toggle-group-item", "");
  bold.setAttribute("data-value", "bold");
  const italic = document.createElement("button");
  italic.setAttribute("data-toggle-group-item", "");
  italic.setAttribute("data-value", "italic");
  group.append(bold, italic);
  const menu = document.createElement("button");
  menu.textContent = "menu";
  root.append(plain, group, menu);
  document.body.append(root);
  const toolbar = bindToolbar(root, options);
  const toggles = bindToggleGroup(group);
  return { root, plain, group, bold, italic, menu, toolbar, toggles };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("toolbar composition", () => {
  it("writes toolbar facts and one tab stop across nested controls", () => {
    const { root, plain, bold, italic, menu } = renderToolbar();

    expect(root.getAttribute("role")).toBe("toolbar");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect([plain, bold, italic, menu].map((item) => item.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);
  });

  it("arrows cross plain buttons and toggle-group items in one scope", () => {
    const { plain, bold, italic, menu, toggles } = renderToolbar();

    plain.focus();
    key(plain, "ArrowRight");
    expect(document.activeElement).toBe(bold);
    expect(toggles.values()).toEqual([]);
    key(bold, "ArrowRight");
    expect(document.activeElement).toBe(italic);
    key(italic, "ArrowRight");
    expect(document.activeElement).toBe(menu);
    key(menu, "ArrowRight");
    expect(document.activeElement).toBe(menu);
  });

  it("toggle activation remains semantic state, not focus behavior", () => {
    const { plain, bold, toggles } = renderToolbar();

    plain.focus();
    key(plain, "ArrowRight");
    bold.click();
    expect(document.activeElement).toBe(bold);
    expect(toggles.values()).toEqual(["bold"]);
    expect(bold.getAttribute("aria-pressed")).toBe("true");
  });

  it("refresh adopts dynamically inserted controls", () => {
    const { root, plain, toolbar } = renderToolbar();
    const inserted = document.createElement("button");
    inserted.textContent = "inserted";
    plain.after(inserted);
    toolbar.refresh();

    plain.focus();
    key(plain, "ArrowRight");
    expect(document.activeElement).toBe(inserted);
    expect(root.contains(inserted)).toBe(true);
  });

  it("vertical toolbars use vertical arrows", () => {
    const { plain, bold, menu } = renderToolbar({ orientation: "vertical" });

    plain.focus();
    key(plain, "ArrowRight");
    expect(document.activeElement).toBe(plain);
    key(plain, "ArrowDown");
    expect(document.activeElement).toBe(bold);
    key(bold, "End");
    expect(document.activeElement).toBe(menu);
  });

  it("disabled toolbar consumes movement keys without moving focus", () => {
    const { root, plain, bold } = renderToolbar({ disabled: true });

    expect(root.getAttribute("aria-disabled")).toBe("true");
    plain.focus();
    key(plain, "ArrowRight");
    expect(document.activeElement).toBe(plain);
    expect(bold.getAttribute("tabindex")).toBe("-1");
  });

  it("dispose removes roving ownership", () => {
    const { plain, bold, toolbar } = renderToolbar();

    toolbar.dispose();
    plain.focus();
    key(plain, "ArrowRight");
    expect(document.activeElement).toBe(plain);
    expect(plain.hasAttribute("tabindex")).toBe(false);
    expect(bold.hasAttribute("tabindex")).toBe(false);
  });
});

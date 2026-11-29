// The menu is the deepest overlay in the kit: recursive trees, submenus with
// their own positioning and exit settlement, typeahead, and dismissal
// arbitration. Smoke tests cannot prove any of it, so these drive the real
// interactions.
import { describe, expect, it, vi } from "vite-plus/test";
import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick } from "vue";
import { Menu } from "../src/menu";

const ITEMS = [
  { id: "cut", label: "Cut" },
  { id: "copy", label: "Copy" },
  { id: "paste", label: "Paste", shortcut: "⌘V" },
  { id: "sep", label: "", kind: "separator" },
  {
    id: "share", kind: "submenu",
    label: "Share",
    children: [
      { id: "email", label: "Email" },
      { id: "link", label: "Copy Link" },
    ],
  },
] as never[];

function mountMenu(props: Record<string, unknown> = {}, attrs: Record<string, unknown> = {}) {
  return mount(
    defineComponent({
      setup: () => () => h(Menu as never, { items: ITEMS, defaultOpen: true, ...props, ...attrs }),
    }),
    { attachTo: document.body },
  );
}

describe("menu headless interaction", () => {
  it("renders the tree into the layer root with labels and shortcuts", async () => {
    const wrapper = mountMenu();
    await nextTick();
    await nextTick();
    const panel = document.body.querySelector("[data-menu-panel], [role='menu']");
    expect(panel).not.toBeNull();
    const labels = [...document.body.querySelectorAll("[data-menu-label]")].map((n) => n.textContent);
    expect(labels).toEqual(expect.arrayContaining(["Cut", "Copy", "Paste", "Share"]));
    expect(document.body.textContent).toContain("⌘V");
    wrapper.unmount();
  });

  it("reports a selection through onSelect when an item is activated", async () => {
    const onSelect = vi.fn();
    const wrapper = mountMenu({}, { onSelect });
    await nextTick();
    await nextTick();
    const copy = [...document.body.querySelectorAll("[data-menu-label]")].find(
      (n) => n.textContent === "Copy",
    );
    expect(copy).toBeDefined();
    (copy as HTMLElement).closest("[role='menuitem'], [data-menu-item], li, div")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    await nextTick();
    expect(onSelect).toHaveBeenCalled();
    expect(String(onSelect.mock.calls[0]?.[0] ?? onSelect.mock.calls[0])).toContain("copy");
    wrapper.unmount();
  });

  it("expands a submenu and renders its children", async () => {
    const wrapper = mountMenu();
    await nextTick();
    await nextTick();
    const share = [...document.body.querySelectorAll("[data-menu-label]")].find(
      (n) => n.textContent === "Share",
    );
    const item = share?.closest("[role='menuitem'], li, div") as HTMLElement;
    expect(item).toBeTruthy();
    // A click on a submenu row opens it (the primitive's toggle path).
    item.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextTick();
    await nextTick();
    const after = [...document.body.querySelectorAll("[data-menu-label]")].map((n) => n.textContent);
    expect(after).toEqual(expect.arrayContaining(["Email", "Copy Link"]));
    wrapper.unmount();
  });

  it("closes on Escape and reports through onOpenChange", async () => {
    const onOpenChange = vi.fn();
    const wrapper = mountMenu({}, { onOpenChange });
    await nextTick();
    await nextTick();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    await nextTick();
    expect(onOpenChange.mock.calls.some((call: unknown[]) => call[0] === false)).toBe(true);
    wrapper.unmount();
  });
});

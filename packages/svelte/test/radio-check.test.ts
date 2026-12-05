// The radio group's selection and roving keyboard contract in svelte. The root
// binding is what turns arrow keys into moved DOM focus.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Radio from "../src/radio.svelte";

const apps: Array<Record<string, never>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountRadio(props: Record<string, unknown>): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Radio, { target, props }) as never);
  flushSync();
  return target;
}

const ITEMS = [
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
];
const radios = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('[role="radio"]')];
const checked = (root: ParentNode): string[] => radios(root).filter((radio) => radio.getAttribute("aria-checked") === "true").map((radio) => radio.getAttribute("data-value") ?? "");
const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  flushSync();
};
const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  flushSync();
};

describe("svelte radio", () => {
  it("renders a labelled radiogroup with one row per item", () => {
    const view = mountRadio({ label: "Size", items: ITEMS, defaultValue: "md" });
    const group = view.firstElementChild as HTMLElement;
    expect(group.getAttribute("role")).toBe("radiogroup");
    expect(group.getAttribute("aria-label")).toBe("Size");
    expect(radios(view).map((radio) => radio.getAttribute("data-value"))).toEqual(["sm", "md", "lg"]);
    expect(checked(view)).toEqual(["md"]);
    expect(radios(view).map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("selects on press and reports the value", () => {
    const onChange = vi.fn();
    const view = mountRadio({ label: "Size", items: ITEMS, onChange });
    click(radios(view)[2] as Element);
    expect(onChange).toHaveBeenLastCalledWith("lg", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view)).toEqual(["lg"]);
  });

  it("moves, selects, and focuses on arrows", () => {
    const onChange = vi.fn();
    const view = mountRadio({ label: "Size", items: ITEMS, defaultValue: "sm", onChange });
    key(view.firstElementChild as Element, "ArrowDown");
    expect(onChange).toHaveBeenLastCalledWith("md", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view)).toEqual(["md"]);
    expect(document.activeElement?.getAttribute("data-value")).toBe("md");
    expect(radios(view).map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("moves focus but not the value while readOnly", () => {
    const onChange = vi.fn();
    const view = mountRadio({ label: "Size", items: ITEMS, defaultValue: "sm", readOnly: true, onChange });
    key(view.firstElementChild as Element, "ArrowDown");
    expect(checked(view)).toEqual(["sm"]);
    expect(document.activeElement?.getAttribute("data-value")).toBe("md");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("disables the group and every radio", () => {
    const onChange = vi.fn();
    const view = mountRadio({ label: "Size", items: ITEMS, disabled: true, onChange });
    expect((view.firstElementChild as Element).getAttribute("aria-disabled")).toBe("true");
    expect(radios(view).every((radio) => radio.tabIndex === -1)).toBe(true);
    click(radios(view)[0] as Element);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders indicator, icon, and description content", () => {
    const view = mountRadio({
      label: "Size",
      items: [{ value: "sm", label: "Small", description: "Compact", icon: [{ tag: "i", attrs: { "data-icon-glyph": "" } }] }],
      indicator: [{ tag: "i", attrs: { "data-glyph": "" } }],
    });
    expect(view.querySelector("[data-part=indicator] [data-glyph]")).not.toBeNull();
    expect(view.querySelector("[data-icon] [data-icon-glyph]")).not.toBeNull();
    expect(view.querySelector("[data-description]")?.textContent).toBe("Compact");
  });

  it("keeps hidden form carriers in step with selection", () => {
    const view = mountRadio({ label: "Size", items: ITEMS, name: "size", defaultValue: "sm" });
    const inputs = [...view.querySelectorAll<HTMLInputElement>("input")];
    expect(inputs.map((input) => input.value)).toEqual(["sm", "md", "lg"]);
    expect(inputs.map((input) => input.checked)).toEqual([true, false, false]);
    click(radios(view)[1] as Element);
    expect(inputs.map((input) => input.checked)).toEqual([false, true, false]);
  });
});

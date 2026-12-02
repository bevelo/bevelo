// The composed Combobox on Svelte: the host's markup made of parts, driven with
// real events, asserting the DOM, the ARIA and the reported payloads.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Harness from "./combobox-compound-harness.svelte";
import Combobox from "../src/combobox.svelte";
import type { ComboboxApi } from "../src/combobox.svelte";

const apps: Array<Record<string, unknown>> = [];

afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

const CITIES = [
  { value: "berlin", label: "Berlin" },
  { value: "bern", label: "Bern" },
  { value: "oslo", label: "Oslo" },
];

const settle = async (): Promise<void> => {
  await Promise.resolve();
  flushSync();
  await Promise.resolve();
  flushSync();
};

async function view(props: Record<string, unknown>, component: unknown = Harness) {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as typeof Harness, { target, props }) as Record<string, unknown>;
  apps.push(app);
  await settle();
  const input = document.querySelector<HTMLInputElement>('[data-part="input"], [role="combobox"]')!;
  const options = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="option"][data-value]')];
  const key = async (name: string): Promise<KeyboardEvent> => {
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    await settle();
    return event;
  };
  const type = async (text: string): Promise<void> => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
  };
  const click = async (element: Element): Promise<void> => {
    (element as HTMLElement).click();
    await settle();
  };
  return { app, input, options, key, type, click };
}

describe("composed Combobox (Svelte)", () => {
  it("capability(combobox.compound) wires the input, trigger, label, clear, empty, status and value icon", async () => {
    const onOpenChange = vi.fn();
    const v = await view({ variant: "compound", label: "City", onOpenChange });
    expect(document.querySelector("label[data-part='label']")?.getAttribute("for")).toBe(v.input.id);
    const trigger = document.querySelector<HTMLButtonElement>('[data-part="trigger"]')!;
    await v.click(trigger);
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "imperative" }));
    expect(trigger.textContent).toBe("close");
    expect(document.querySelector('[role="listbox"]')?.id).toBe(v.input.getAttribute("aria-controls"));
    expect(document.querySelector('[data-part="status"]')?.textContent).toBe("3 results");
    await v.type("zzz");
    expect(v.options()).toHaveLength(0);
    expect(document.querySelector('[data-part="empty"]')?.textContent).toBe("Nothing");
    await v.click(document.querySelector('[data-part="clear"]')!);
    expect(v.input.value).toBe("");
    expect(v.options()).toHaveLength(3);
  });

  it("capability(combobox.multiple) chips, chip removal, select-all, value text and maxSelected", async () => {
    const onChange = vi.fn();
    const v = await view({
      variant: "multiple",
      multiple: true,
      maxSelected: 2,
      value: ["berlin"],
      onChange,
      defaultOpen: true,
      itemToLabel: (value: string) => CITIES.find((city) => city.value === value)?.label ?? value,
    });
    expect(document.querySelector('[role="listbox"]')?.getAttribute("aria-multiselectable")).toBe("true");
    await v.click(v.options()[1]!);
    expect(onChange).toHaveBeenLastCalledWith(["berlin", "bern"], expect.objectContaining({ reason: "item-press" }));
    expect([...document.querySelectorAll('[data-part="chip"]')].map((chip) => chip.firstChild?.textContent?.trim())).toEqual([
      "Berlin",
      "Bern",
    ]);
    expect(document.querySelector('[data-part="chips-overflow"]')?.textContent).toBe("2 chosen");
    const oslo = v.options()[2]!;
    expect(oslo.getAttribute("aria-disabled")).toBe("true");
    await v.click(oslo);
    expect(onChange).toHaveBeenCalledTimes(1);
    await v.click(document.querySelector('[data-part="chip-remove"]')!);
    expect(onChange).toHaveBeenLastCalledWith(["bern"], expect.objectContaining({ reason: "chip-remove" }));
    await v.click(document.querySelector('[data-part="select-all"]')!);
    expect(onChange).toHaveBeenLastCalledWith(["berlin", "bern", "oslo"], expect.objectContaining({ reason: "select-all" }));
  });

  it("capability(combobox.custom-value) Enter with no highlighted row chooses the typed text", async () => {
    const onChange = vi.fn();
    const v = await view({ allowCustomValue: true, onChange });
    await v.type("Lisbon");
    expect((await v.key("Enter")).defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("Lisbon", expect.objectContaining({ reason: "item-press" }));
    expect(v.input.value).toBe("Lisbon");
  });

  it("capability(combobox.create) the create row reports the typed text and shows a pending promise", async () => {
    let finish: () => void = () => {};
    const onCreate = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const v = await view({ variant: "create", defaultOpen: true, onCreate });
    expect(document.querySelector('[data-part="create"]')).toBeNull();
    await v.type(" Rome ");
    const row = document.querySelector<HTMLElement>('[data-part="create"]')!;
    expect(row.textContent).toBe("Add Rome");
    await v.click(row);
    expect(onCreate).toHaveBeenCalledWith("Rome");
    expect(row.textContent).toBe("Adding…");
    finish();
    await settle();
    expect(document.querySelector('[data-part="create"]')?.textContent).toBe("Add Rome");
  });

  it("capability(combobox.query) defaultQuery starts the field and filters the rows", async () => {
    const v = await view({ defaultQuery: "ber", defaultOpen: true });
    expect(v.input.value).toBe("ber");
    expect(v.options().map((option) => option.dataset.value)).toEqual(["berlin", "bern"]);
  });

  it("capability(combobox.highlight) capability(combobox.loop) the arrows report the highlight and wrap only with loop", async () => {
    const onHighlight = vi.fn();
    const v = await view({ onHighlight });
    await v.key("ArrowDown");
    expect(document.querySelector('[data-part="content"]')).not.toBeNull();
    await v.key("ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("berlin", { index: 0 });
    expect(v.input.getAttribute("aria-activedescendant")).toBe(v.options()[0]!.id);
    expect(v.options()[0]!.hasAttribute("data-highlighted")).toBe(true);
    await v.key("ArrowUp");
    expect(onHighlight).toHaveBeenLastCalledWith("oslo", { index: 2 });
    await unmount(apps.pop() as never);
    document.body.innerHTML = "";

    const stuck = vi.fn();
    const bounded = await view({ loop: false, onHighlight: stuck, defaultOpen: true });
    await bounded.key("ArrowDown");
    await bounded.key("ArrowUp");
    expect(stuck).toHaveBeenCalledTimes(1);
  });

  it("capability(combobox.read-only) a read-only combobox never opens or changes", async () => {
    const onOpenChange = vi.fn();
    const v = await view({ readOnly: true, defaultValue: "oslo", onOpenChange });
    expect(v.input.readOnly).toBe(true);
    await v.key("ArrowDown");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(document.querySelector('[data-part="content"]')).toBeNull();
  });

  it("capability(combobox.items) the list receives items, emptyItems while the query is empty, and itemToLabel names values", async () => {
    const v = await view({
      variant: "items",
      items: ["berlin", "oslo", "bern"],
      emptyItems: ["bern"],
      multiple: true,
      defaultValue: ["oslo"],
      itemToLabel: (value: string) => value.toUpperCase(),
      defaultOpen: true,
    });
    expect(document.querySelector('[data-part="value"]')?.textContent).toBe("OSLO");
    expect(v.options().map((option) => option.dataset.value)).toEqual(["bern"]);
    await v.type("l");
    expect(v.options().map((option) => option.dataset.value)).toEqual(["berlin", "oslo"]);
  });

  it("capability(combobox.custom-items) rows render their own content from the item state and the match segments", async () => {
    const v = await view({ variant: "custom", defaultValue: "bern", defaultOpen: true });
    await v.type("er");
    const [berlin, bern] = v.options();
    expect(berlin!.querySelector("mark")?.textContent).toBe("er");
    expect(bern!.getAttribute("aria-selected")).toBe("true");
    expect(bern!.querySelector('[data-part="indicator"]')).not.toBeNull();
    expect(berlin!.querySelector('[data-part="indicator"]')).toBeNull();
    expect(berlin!.querySelector('[data-part="icon"]')?.hasAttribute("data-mirror")).toBe(true);
    await v.type("");
    expect(v.options()[2]!.textContent).toContain("(off)");
  });

  it("capability(combobox.groups) groups are labelled and separated", async () => {
    const v = await view({ variant: "groups", defaultOpen: true });
    const groups = [...document.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(document.getElementById(groups[1]!.getAttribute("aria-labelledby")!)?.textContent).toBe("Norway");
    expect(document.querySelectorAll('[role="separator"]')).toHaveLength(1);
    await v.key("ArrowDown");
    await v.key("ArrowDown");
    expect(v.input.getAttribute("aria-activedescendant")).toBe(v.options()[1]!.id);
  });

  it("capability(combobox.controller) api() opens, sets, reads and focuses in both forms", async () => {
    const v = await view({ multiple: true });
    const api = (v.app.api as () => ComboboxApi)();
    api.open();
    await settle();
    expect(api.isOpen()).toBe(true);
    api.setValue(["oslo", "bern"]);
    expect(api.getValue()).toEqual(["oslo", "bern"]);
    api.focus();
    expect(document.activeElement).toBe(v.input);
    await unmount(apps.pop() as never);
    document.body.innerHTML = "";

    const data = await view({ label: "City", options: CITIES }, Combobox);
    const dataApi = (data.app.api as () => { setValue(value: string): void; getValue(): unknown; focus(): void })();
    dataApi.setValue("oslo");
    expect(dataApi.getValue()).toBe("oslo");
    dataApi.focus();
    expect(document.activeElement?.getAttribute("role")).toBe("combobox");
  });
});

describe("Combobox placement and container (Svelte)", () => {
  it("capability(combobox.placement) side and align compose the panel's placement", async () => {
    await view({ label: "City", options: CITIES, side: "bottom", align: "end", defaultOpen: true }, Combobox);
    await settle();
    expect(document.querySelector('[data-slot="combobox-content"]')?.getAttribute("data-placement")).toBe("bottom-end");
  });

  it("capability(combobox.container) the panel portals into the host's container", async () => {
    const target = document.createElement("section");
    document.body.append(target);
    await view({ label: "City", options: CITIES, container: target, defaultOpen: true }, Combobox);
    expect(target.querySelector('[data-slot="combobox-content"]')).not.toBeNull();
  });
});

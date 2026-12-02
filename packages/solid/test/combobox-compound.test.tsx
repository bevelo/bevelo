// The composed Combobox on Solid: the host's markup made of parts, driven with
// real events, asserting the DOM, the ARIA and the reported payloads.

import { For, createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxChipsOverflow,
  ComboboxClear,
  ComboboxContent,
  ComboboxCreate,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIcon,
  ComboboxItemIndicator,
  ComboboxItemText,
  ComboboxLabel,
  ComboboxList,
  ComboboxSelectAll,
  ComboboxSeparator,
  ComboboxStatus,
  ComboboxTrigger,
  ComboboxValue,
  ComboboxValueIcon,
  createComboboxController,
} from "../src/combobox";
import type { ComboboxListData } from "../src/combobox";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const CITIES = [
  { value: "berlin", label: "Berlin" },
  { value: "bern", label: "Bern" },
  { value: "oslo", label: "Oslo" },
];

const settle = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

function Rows(): JSX.Element {
  return (
    <For each={CITIES}>
      {(city) => (
        <ComboboxItem value={city.value} label={city.label}>
          <ComboboxItemText />
          <ComboboxItemIndicator>✓</ComboboxItemIndicator>
        </ComboboxItem>
      )}
    </For>
  );
}

async function view(node: () => JSX.Element) {
  const host = document.createElement("div");
  document.body.append(host);
  dispose = render(node, host);
  await settle();
  const input = document.querySelector<HTMLInputElement>('[data-part="input"]')!;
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
  return { input, options, key, type };
}

const basic = (props: Record<string, unknown> = {}) => () => (
  <Combobox {...props}>
    <ComboboxInput />
    <ComboboxContent>
      <ComboboxList>
        <Rows />
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
);

describe("composed Combobox (Solid)", () => {
  it("capability(combobox.compound) wires the input, trigger, label, clear, empty, status and value icon", async () => {
    const onOpenChange = vi.fn();
    const v = await view(() => (
      <Combobox label="City" onOpenChange={onOpenChange}>
        <ComboboxLabel>City</ComboboxLabel>
        <ComboboxValueIcon>★</ComboboxValueIcon>
        <ComboboxInput />
        <ComboboxTrigger>{(state: { open: boolean }) => (state.open ? "close" : "open")}</ComboboxTrigger>
        <ComboboxClear />
        <ComboboxContent>
          <ComboboxList>
            <Rows />
          </ComboboxList>
          <ComboboxEmpty>Nothing</ComboboxEmpty>
          <ComboboxStatus>{(state: { count: number }) => `${state.count} results`}</ComboboxStatus>
        </ComboboxContent>
      </Combobox>
    ));
    expect(document.querySelector("label[data-part='label']")?.getAttribute("for")).toBe(v.input.id);
    const trigger = document.querySelector<HTMLButtonElement>('[data-part="trigger"]')!;
    trigger.click();
    await settle();
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "imperative" }));
    expect(trigger.textContent).toBe("close");
    expect(document.querySelector('[role="listbox"]')?.id).toBe(v.input.getAttribute("aria-controls"));
    expect(document.querySelector('[data-part="status"]')?.textContent).toBe("3 results");
    await v.type("zzz");
    expect(v.options()).toHaveLength(0);
    expect(document.querySelector('[data-part="empty"]')?.textContent).toBe("Nothing");
    document.querySelector<HTMLButtonElement>('[data-part="clear"]')!.click();
    await settle();
    expect(v.input.value).toBe("");
    expect(v.options()).toHaveLength(3);
  });

  it("capability(combobox.multiple) chips, chip removal, select-all, value text and maxSelected", async () => {
    const [values, setValues] = createSignal<string[]>(["berlin"]);
    const onChange = vi.fn((next: string[]) => setValues(next));
    const v = await view(() => (
      <Combobox
        multiple
        maxSelected={2}
        value={values()}
        onChange={onChange as never}
        defaultOpen
        itemToLabel={(value: string) => CITIES.find((city) => city.value === value)?.label ?? value}
      >
        <ComboboxChips>
          <ComboboxValue>
            {(state: { values: readonly string[]; labels: readonly string[] }) => (
              <For each={state.values}>
                {(value, index) => (
                  <ComboboxChip value={value}>
                    {state.labels[index()]}
                    <ComboboxChipRemove aria-label="Remove" />
                  </ComboboxChip>
                )}
              </For>
            )}
          </ComboboxValue>
          <ComboboxChipsOverflow>{(state: { count: number }) => `${state.count} chosen`}</ComboboxChipsOverflow>
        </ComboboxChips>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxSelectAll />
          <ComboboxList>
            <Rows />
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    ));
    expect(document.querySelector('[role="listbox"]')?.getAttribute("aria-multiselectable")).toBe("true");
    v.options()[1]!.click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith(["berlin", "bern"], expect.objectContaining({ reason: "item-press" }));
    expect([...document.querySelectorAll('[data-part="chip"]')].map((chip) => chip.firstChild?.textContent)).toEqual(["Berlin", "Bern"]);
    expect(document.querySelector('[data-part="chips-overflow"]')?.textContent).toBe("2 chosen");
    const oslo = v.options()[2]!;
    expect(oslo.getAttribute("aria-disabled")).toBe("true");
    oslo.click();
    await settle();
    expect(values()).toEqual(["berlin", "bern"]);
    document.querySelector<HTMLButtonElement>('[data-part="chip-remove"]')!.click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith(["bern"], expect.objectContaining({ reason: "chip-remove" }));
    document.querySelector<HTMLElement>('[data-part="select-all"]')!.click();
    await settle();
    expect(onChange).toHaveBeenLastCalledWith(["berlin", "bern", "oslo"], expect.objectContaining({ reason: "select-all" }));
  });

  it("capability(combobox.custom-value) Enter with no highlighted row chooses the typed text", async () => {
    const onChange = vi.fn();
    const v = await view(basic({ allowCustomValue: true, onChange }));
    await v.type("Lisbon");
    expect((await v.key("Enter")).defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("Lisbon", expect.objectContaining({ reason: "item-press" }));
    expect(v.input.value).toBe("Lisbon");
  });

  it("capability(combobox.create) the create row reports the typed text and shows a pending promise", async () => {
    let finish: () => void = () => {};
    const onCreate = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const v = await view(() => (
      <Combobox defaultOpen>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            <Rows />
          </ComboboxList>
          <ComboboxCreate onCreate={onCreate}>
            {(state: { query: string; pending: boolean }) => (state.pending ? "Adding…" : `Add ${state.query}`)}
          </ComboboxCreate>
        </ComboboxContent>
      </Combobox>
    ));
    expect(document.querySelector('[data-part="create"]')).toBeNull();
    await v.type(" Rome ");
    const row = document.querySelector<HTMLElement>('[data-part="create"]')!;
    expect(row.textContent).toBe("Add Rome");
    row.click();
    await settle();
    expect(onCreate).toHaveBeenCalledWith("Rome");
    expect(row.textContent).toBe("Adding…");
    finish();
    await settle();
    expect(document.querySelector('[data-part="create"]')?.textContent).toBe("Add Rome");
  });

  it("capability(combobox.query) defaultQuery starts the field and filters the rows", async () => {
    const v = await view(basic({ defaultQuery: "ber", defaultOpen: true }));
    expect(v.input.value).toBe("ber");
    expect(v.options().map((option) => option.dataset.value)).toEqual(["berlin", "bern"]);
  });

  it("capability(combobox.highlight) capability(combobox.loop) the arrows report the highlight and wrap only with loop", async () => {
    const onHighlight = vi.fn();
    const v = await view(basic({ onHighlight }));
    await v.key("ArrowDown");
    expect(document.querySelector('[data-part="content"]')).not.toBeNull();
    await v.key("ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("berlin", { index: 0 });
    expect(v.input.getAttribute("aria-activedescendant")).toBe(v.options()[0]!.id);
    expect(v.options()[0]!.hasAttribute("data-highlighted")).toBe(true);
    await v.key("ArrowUp");
    expect(onHighlight).toHaveBeenLastCalledWith("oslo", { index: 2 });
    dispose?.();
    document.body.innerHTML = "";

    const stuck = vi.fn();
    const bounded = await view(basic({ loop: false, onHighlight: stuck, defaultOpen: true }));
    await bounded.key("ArrowDown");
    await bounded.key("ArrowUp");
    expect(stuck).toHaveBeenCalledTimes(1);
  });

  it("capability(combobox.read-only) a read-only combobox never opens or changes", async () => {
    const onOpenChange = vi.fn();
    const v = await view(basic({ readOnly: true, defaultValue: "oslo", onOpenChange }));
    expect(v.input.readOnly).toBe(true);
    await v.key("ArrowDown");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(document.querySelector('[data-part="content"]')).toBeNull();
  });

  it("capability(combobox.items) the list receives items, emptyItems while the query is empty, and itemToLabel names values", async () => {
    const items: ComboboxListData = ["berlin", "oslo", "bern"];
    const v = await view(() => (
      <Combobox
        items={items}
        emptyItems={["bern"]}
        multiple
        defaultValue={["oslo"]}
        itemToLabel={(value: string) => value.toUpperCase()}
        defaultOpen
      >
        <ComboboxValue />
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            {(state: { items: ComboboxListData }) => (
              <For each={state.items as string[]}>{(item) => <ComboboxItem value={item}>{item}</ComboboxItem>}</For>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    ));
    expect(document.querySelector('[data-part="value"]')?.textContent).toBe("OSLO");
    expect(v.options().map((option) => option.dataset.value)).toEqual(["bern"]);
    await v.type("l");
    expect(v.options().map((option) => option.dataset.value)).toEqual(["berlin", "oslo"]);
  });

  it("capability(combobox.custom-items) rows render their own content from the item state and the match segments", async () => {
    const v = await view(() => (
      <Combobox defaultValue="bern" defaultOpen>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            <For each={CITIES}>
              {(city) => (
                <ComboboxItem value={city.value} label={city.label} disabled={city.value === "oslo"}>
                  {(state: { disabled: boolean }) => (
                    <>
                      <ComboboxItemIcon mirror>→</ComboboxItemIcon>
                      <ComboboxItemText>
                        {(text: { segments: readonly { text: string; match: boolean }[] }) => (
                          <For each={text.segments}>{(segment) => (segment.match ? <mark>{segment.text}</mark> : segment.text)}</For>
                        )}
                      </ComboboxItemText>
                      {state.disabled ? " (off)" : ""}
                      <ComboboxItemIndicator>✓</ComboboxItemIndicator>
                    </>
                  )}
                </ComboboxItem>
              )}
            </For>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    ));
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
    const v = await view(() => (
      <Combobox defaultOpen>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            <ComboboxGroup>
              <ComboboxGroupLabel>Germany</ComboboxGroupLabel>
              <ComboboxItem value="berlin">Berlin</ComboboxItem>
            </ComboboxGroup>
            <ComboboxSeparator />
            <ComboboxGroup>
              <ComboboxGroupLabel>Norway</ComboboxGroupLabel>
              <ComboboxItem value="oslo">Oslo</ComboboxItem>
            </ComboboxGroup>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    ));
    const groups = [...document.querySelectorAll<HTMLElement>('[role="group"]')];
    expect(groups).toHaveLength(2);
    expect(document.getElementById(groups[1]!.getAttribute("aria-labelledby")!)?.textContent).toBe("Norway");
    expect(document.querySelectorAll('[role="separator"]')).toHaveLength(1);
    await v.key("ArrowDown");
    await v.key("ArrowDown");
    expect(v.input.getAttribute("aria-activedescendant")).toBe(v.options()[1]!.id);
  });

  it("capability(combobox.controller) the controller opens, sets, reads and focuses in both forms", async () => {
    const controller = createComboboxController();
    await view(() => (
      <Combobox controller={controller} multiple>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            <Rows />
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    ));
    controller.open();
    await settle();
    expect(controller.isOpen()).toBe(true);
    controller.setValue(["oslo", "bern"]);
    expect(controller.getValue()).toEqual(["oslo", "bern"]);
    controller.focus();
    expect(document.activeElement).toBe(document.querySelector('[data-part="input"]'));
    dispose?.();
    document.body.innerHTML = "";

    const data = createComboboxController();
    await view(() => <Combobox controller={data} label="City" options={CITIES} />);
    data.setValue("oslo");
    expect(data.getValue()).toBe("oslo");
    data.focus();
    expect(document.activeElement?.getAttribute("role")).toBe("combobox");
  });
});

describe("Combobox placement and container (Solid)", () => {
  it("capability(combobox.placement) side and align compose the panel's placement", async () => {
    await view(() => <Combobox label="City" options={CITIES} side="bottom" align="end" defaultOpen />);
    await settle();
    expect(document.querySelector('[data-slot="combobox-content"]')?.getAttribute("data-placement")).toBe("bottom-end");
  });

  it("capability(combobox.container) the panel portals into the host's container", async () => {
    const target = document.createElement("section");
    document.body.append(target);
    await view(() => <Combobox label="City" options={CITIES} container={target} defaultOpen />);
    expect(target.querySelector('[data-slot="combobox-content"]')).not.toBeNull();
  });
});

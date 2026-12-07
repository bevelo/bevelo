// The compound Combobox: children compose the input, trigger, list, items,
// chips and status. These drive it the way the examples do, by typing,
// clicking and the keyboard, and read back the DOM and the callbacks.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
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

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  // The list portals into the body, so queries start there.
  return { container: document.body, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const fruits = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
];

const input = (root: ParentNode) => root.querySelector<HTMLInputElement>('[role="combobox"]') as HTMLInputElement;
const options = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-part="option"]')];
const option = (root: ParentNode, value: string) =>
  root.querySelector<HTMLElement>(`[data-part="option"][data-value="${value}"]`) as HTMLElement;

function type(target: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function Items(props: { readonly disabledValue?: string | undefined }) {
  return (
    <>
      {fruits.map((fruit) => (
        <ComboboxItem key={fruit.value} value={fruit.value} label={fruit.label} disabled={fruit.value === props.disabledValue}>
          <ComboboxItemText />
          <ComboboxItemIndicator>*</ComboboxItemIndicator>
        </ComboboxItem>
      ))}
    </>
  );
}

function Single(props: Record<string, unknown>) {
  return (
    <Combobox label="Fruit" {...props}>
      <ComboboxLabel>Fruit</ComboboxLabel>
      <ComboboxInput placeholder="Pick" />
      <ComboboxTrigger aria-label="Show">{({ open }) => (open ? "close" : "open")}</ComboboxTrigger>
      <ComboboxClear />
      <ComboboxContent>
        <ComboboxEmpty>Nothing found</ComboboxEmpty>
        <ComboboxList>
          <Items disabledValue={props.disabledValue as string | undefined} />
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

describe("compound Combobox, single value", () => {
  it("opens from the trigger and closes again", () => {
    const onOpenChange = vi.fn();
    const view = render(<Single onOpenChange={onOpenChange} />);
    const root = view.container.querySelector('[data-slot="combobox"]') as HTMLElement;
    expect(root.getAttribute("aria-label")).toBe("Fruit");
    expect(view.container.querySelector('[data-part="label"]')?.textContent).toBe("Fruit");
    expect(input(view.container).getAttribute("aria-expanded")).toBe("false");
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
    const trigger = view.container.querySelector('[data-part="trigger"]') as HTMLElement;
    expect(trigger.textContent).toBe("open");
    click(trigger);
    expect(input(view.container).getAttribute("aria-expanded")).toBe("true");
    expect(trigger.textContent).toBe("close");
    expect(options(view.container).map((el) => el.textContent)).toEqual(["Apple*", "Banana*", "Cherry*"].map((t) => t.slice(0, -1)));
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "trigger-press" }));
    click(trigger);
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("links the input to the list and the highlighted option", () => {
    const view = render(<Single />);
    const field = input(view.container);
    expect(field.getAttribute("aria-controls")).toBeNull();
    press(field, "ArrowDown");
    const listbox = view.container.querySelector<HTMLElement>('[role="listbox"]') as HTMLElement;
    expect(listbox.id).not.toBe("");
    expect(field.getAttribute("aria-controls")).toBe(listbox.id);
    expect(field.getAttribute("aria-activedescendant")).toBe(option(view.container, "apple").id);
    press(field, "ArrowDown");
    const ids = options(view.container).map((el) => el.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => id !== "")).toBe(true);
    expect(field.getAttribute("aria-activedescendant")).toBe(option(view.container, "banana").id);
    press(field, "Escape");
    expect(field.hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("reports only real open changes, with input-change for typing", () => {
    const onOpenChange = vi.fn();
    const view = render(<Single onOpenChange={onOpenChange} />);
    type(input(view.container), "a");
    type(input(view.container), "ap");
    type(input(view.container), "app");
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: "input-change" }));
  });

  it("filters items as the user types and shows the empty state", () => {
    const onInput = vi.fn();
    const view = render(<Single onInput={onInput} />);
    type(input(view.container), "an");
    expect(onInput).toHaveBeenLastCalledWith("an");
    expect(options(view.container).map((el) => el.dataset.value)).toEqual(["banana"]);
    expect(view.container.querySelector('[data-part="empty"]')).toBeNull();
    type(input(view.container), "zzz");
    expect(options(view.container)).toEqual([]);
    expect(view.container.querySelector('[data-part="empty"]')?.textContent).toBe("Nothing found");
  });

  it("chooses an item with a click, fills the input and closes", () => {
    const onChange = vi.fn();
    const view = render(<Single onChange={onChange} />);
    click(view.container.querySelector('[data-part="trigger"]') as HTMLElement);
    click(option(view.container, "cherry"));
    expect(onChange).toHaveBeenLastCalledWith("cherry", expect.objectContaining({ reason: "item-press" }));
    expect(input(view.container).value).toBe("Cherry");
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
    click(view.container.querySelector('[data-part="trigger"]') as HTMLElement);
    const chosen = option(view.container, "cherry");
    expect(chosen.getAttribute("aria-selected")).toBe("true");
    expect(chosen.querySelector('[data-part="indicator"]')?.textContent).toBe("*");
    expect(options(view.container).map((el) => el.dataset.value)).toEqual(["apple", "banana", "cherry"]);
  });

  it("moves the highlight with the arrow keys, wrapping, and chooses with Enter", () => {
    const onChange = vi.fn();
    const onHighlight = vi.fn();
    const view = render(<Single onChange={onChange} onHighlight={onHighlight} />);
    const field = input(view.container);
    const open = press(field, "ArrowDown");
    expect(open.defaultPrevented).toBe(true);
    expect(field.getAttribute("aria-expanded")).toBe("true");
    expect(option(view.container, "apple").hasAttribute("data-highlighted")).toBe(true);
    expect(onHighlight).toHaveBeenLastCalledWith("apple", { index: 0 });
    press(field, "ArrowUp");
    expect(option(view.container, "cherry").hasAttribute("data-highlighted")).toBe(true);
    press(field, "ArrowDown");
    expect(option(view.container, "apple").hasAttribute("data-highlighted")).toBe(true);
    press(field, "ArrowDown");
    const enter = press(field, "Enter");
    expect(enter.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith("banana", expect.anything());
  });

  it("stops at the ends when loop is off and skips disabled items", () => {
    const view = render(<Single loop={false} disabledValue="banana" defaultOpen />);
    const field = input(view.container);
    press(field, "ArrowUp");
    expect(option(view.container, "cherry").hasAttribute("data-highlighted")).toBe(true);
    press(field, "ArrowDown");
    expect(option(view.container, "cherry").hasAttribute("data-highlighted")).toBe(true);
    press(field, "ArrowUp");
    expect(option(view.container, "apple").hasAttribute("data-highlighted")).toBe(true);
    press(field, "ArrowUp");
    expect(option(view.container, "apple").hasAttribute("data-highlighted")).toBe(true);
    const banana = option(view.container, "banana");
    expect(banana.getAttribute("aria-disabled")).toBe("true");
  });

  it("highlights an item under the pointer and ignores clicks on disabled ones", () => {
    const onChange = vi.fn();
    const view = render(<Single onChange={onChange} disabledValue="banana" defaultOpen />);
    act(() => {
      option(view.container, "cherry").dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    });
    expect(option(view.container, "cherry").hasAttribute("data-highlighted")).toBe(true);
    click(option(view.container, "banana"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("closes on Escape", () => {
    const onOpenChange = vi.fn();
    const view = render(<Single defaultOpen onOpenChange={onOpenChange} />);
    const escape = press(input(view.container), "Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("clears the value and the query", () => {
    const onChange = vi.fn();
    const view = render(<Single defaultValue="banana" itemToLabel={(v: string) => v.toUpperCase()} onChange={onChange} />);
    expect(input(view.container).value).toBe("BANANA");
    click(view.container.querySelector('[data-part="clear"]') as HTMLElement);
    expect(onChange).toHaveBeenLastCalledWith(null, expect.objectContaining({ reason: "clear-press" }));
    expect(input(view.container).value).toBe("");
  });

  it("does nothing while disabled or read-only", () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(<Single disabled onChange={onChange} onOpenChange={onOpenChange} />);
    expect(input(view.container).disabled).toBe(true);
    expect((view.container.querySelector('[data-part="trigger"]') as HTMLButtonElement).disabled).toBe(true);
    press(input(view.container), "ArrowDown");
    view.rerender(<Single readOnly onChange={onChange} onOpenChange={onOpenChange} />);
    expect(input(view.container).readOnly).toBe(true);
    click(view.container.querySelector('[data-part="trigger"]') as HTMLElement);
    type(input(view.container), "x");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("accepts a custom value with Enter when allowed", () => {
    const onChange = vi.fn();
    const view = render(<Single allowCustomValue onChange={onChange} />);
    type(input(view.container), "  kiwi ");
    press(input(view.container), "Enter");
    expect(onChange).toHaveBeenLastCalledWith("kiwi", expect.anything());
  });

  it("keeps a controlled value and query", () => {
    const onChange = vi.fn();
    const onInput = vi.fn();
    const view = render(<Single value="apple" inputValue="App" onChange={onChange} onInput={onInput} defaultOpen />);
    expect(input(view.container).value).toBe("App");
    click(option(view.container, "apple"));
    expect(onChange).toHaveBeenLastCalledWith("apple", expect.anything());
    expect(input(view.container).value).toBe("App");
    view.rerender(<Single value={null} inputValue="" onChange={onChange} onInput={onInput} open />);
    expect(option(view.container, "apple").getAttribute("aria-selected")).toBe("false");
  });

  it("filters by prefix or not at all", () => {
    const view = render(<Single filter="startsWith" defaultOpen />);
    type(input(view.container), "an");
    expect(options(view.container)).toEqual([]);
    type(input(view.container), "ch");
    expect(options(view.container).map((el) => el.dataset.value)).toEqual(["cherry"]);
    view.rerender(<Single filter={false} defaultOpen />);
    type(input(view.container), "zzz");
    expect(options(view.container).length).toBe(3);
  });

  it("highlights the matched text of each item", () => {
    const view = render(
      <Combobox defaultOpen>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            <ComboboxItem value="banana" label="Banana">
              <ComboboxItemIcon mirror>i</ComboboxItemIcon>
              <ComboboxItemText>
                {({ segments }) => segments.map((s, i) => (s.match ? <mark key={i}>{s.text}</mark> : s.text))}
              </ComboboxItemText>
            </ComboboxItem>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );
    type(input(view.container), "nan");
    expect(view.container.querySelector("mark")?.textContent).toBe("nan");
    expect(view.container.querySelector('[data-part="icon"]')?.hasAttribute("data-mirror")).toBe(true);
  });

  it("drives the value through its controller", () => {
    const controller = createComboboxController();
    const onChange = vi.fn();
    const view = render(<Single controller={controller} onChange={onChange} />);
    act(() => controller.open());
    expect(controller.isOpen()).toBe(true);
    act(() => controller.toggle());
    expect(controller.isOpen()).toBe(false);
    act(() => controller.setValue("banana"));
    expect(onChange).toHaveBeenLastCalledWith("banana", expect.anything());
    expect(controller.inputValue()).toBe("Banana");
    expect(controller.getValue()).toBe("banana");
    act(() => controller.setValue(null));
    expect(onChange).toHaveBeenLastCalledWith(null, expect.anything());
    act(() => controller.setQuery("ch"));
    expect(controller.displayedText()).toBe("ch");
    act(() => controller.focus());
    expect(document.activeElement).toBe(input(view.container));
    act(() => controller.open());
    act(() => controller.close());
    expect(controller.isOpen()).toBe(false);
  });
});

function Multi(props: Record<string, unknown>) {
  return (
    <Combobox multiple {...props}>
      <ComboboxChips>
        <ComboboxValue>
          {(state) =>
            (state.value as string[]).map((value, index) => (
              <ComboboxChip key={value} value={value}>
                {state.labels[index]}
                <ComboboxChipRemove aria-label={`Remove ${state.labels[index]}`} />
              </ComboboxChip>
            ))
          }
        </ComboboxValue>
        <ComboboxInput />
      </ComboboxChips>
      <ComboboxContent keepMounted>
        <ComboboxList>
          <ComboboxSelectAll>{({ checked, indeterminate }) => (checked ? "all" : indeterminate ? "some" : "none")}</ComboboxSelectAll>
          <ComboboxSeparator />
          <ComboboxGroup label="Fruit">
            <ComboboxGroupLabel>Fruit</ComboboxGroupLabel>
            <Items />
          </ComboboxGroup>
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

describe("compound Combobox, multiple values", () => {
  it("toggles items into chips and removes them", () => {
    const onChange = vi.fn();
    const view = render(<Multi defaultValue={["apple"]} onChange={onChange} />);
    expect(view.container.querySelectorAll('[data-part="chip"]').length).toBe(1);
    click(option(view.container, "cherry"));
    expect(onChange).toHaveBeenLastCalledWith(["apple", "cherry"], expect.anything());
    click(option(view.container, "apple"));
    expect(onChange).toHaveBeenLastCalledWith(["cherry"], expect.anything());
    const remove = view.container.querySelector('[aria-label="Remove Cherry"]') as HTMLElement;
    click(remove);
    expect(onChange).toHaveBeenLastCalledWith([], expect.objectContaining({ reason: "chip-remove" }));
    expect(view.container.querySelector('[data-part="chip"]')).toBeNull();
  });

  it("selects all enabled items, then none", () => {
    const onChange = vi.fn();
    const view = render(<Multi onChange={onChange} />);
    const all = view.container.querySelector('[data-part="select-all"]') as HTMLElement;
    expect(all.textContent).toBe("none");
    click(option(view.container, "apple"));
    expect(all.textContent).toBe("some");
    click(all);
    expect(onChange).toHaveBeenLastCalledWith(["apple", "banana", "cherry"], expect.objectContaining({ reason: "select-all" }));
    expect(all.textContent).toBe("all");
    click(all);
    expect(onChange).toHaveBeenLastCalledWith([], expect.anything());
    expect(view.container.querySelector('[role="separator"]')).not.toBeNull();
    expect(view.container.querySelector('[role="group"] [data-scope="group"]')?.textContent).toBe("Fruit");
  });

  it("disables unselected items once maxSelected is reached", () => {
    const onChange = vi.fn();
    const view = render(<Multi maxSelected={1} defaultValue={["apple"]} onChange={onChange} />);
    const banana = option(view.container, "banana");
    expect(banana.getAttribute("aria-disabled")).toBe("true");
    click(banana);
    expect(onChange).not.toHaveBeenCalled();
    expect(option(view.container, "apple").hasAttribute("aria-disabled")).toBe(false);
  });

  it("truncates the value label and counts overflow", () => {
    const view = render(
      <Combobox multiple defaultValue={["apple", "banana", "cherry"]} itemToLabel={(v: string) => v}>
        <ComboboxValue maxLabels={1} placeholder="None" />
        <ComboboxValue maxLabels={1} getMoreLabel={(n) => `${n} others`} data-testid="more" />
        <ComboboxChipsOverflow render={(props, state) => <span {...props}>{state.count}</span>} />
        <ComboboxValueIcon>v</ComboboxValueIcon>
      </Combobox>,
    );
    const values = view.container.querySelectorAll('[data-part="value"]');
    expect(values[0]?.textContent).toBe("apple and 2 more");
    expect(values[1]?.textContent).toBe("apple and 2 others");
    // Nothing is measured in jsdom, so no chip is hidden and the count is 0.
    expect(view.container.querySelector('[data-part="chips-overflow"]')?.textContent).toBe("0");
    expect(view.container.querySelector('[data-part="value-icon"]')?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the value placeholder with nothing chosen", () => {
    const view = render(
      <Combobox multiple>
        <ComboboxValue placeholder="None" />
      </Combobox>,
    );
    expect(view.container.querySelector('[data-part="value"]')?.textContent).toBe("None");
  });
});

describe("compound Combobox status and create rows", () => {
  it("reports the status and count", () => {
    const view = render(
      <Combobox status="loading" defaultOpen>
        <ComboboxInput />
        <ComboboxStatus>{(s) => `${s.status}:${s.loading}:${s.count}:${s.empty}`}</ComboboxStatus>
        <ComboboxContent>
          <ComboboxEmpty>{(s) => (s.loading ? "Loading" : null)}</ComboboxEmpty>
          <ComboboxList>
            <Items />
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("loading:true:3:false");
    expect(view.container.querySelector('[data-part="empty"]')?.textContent).toBe("Loading");
  });

  it("offers a create row once the query is long enough and reports pending and errors", async () => {
    let reject: ((reason: unknown) => void) | undefined;
    const onCreate = vi.fn(
      () =>
        new Promise((_resolve, rejectPromise) => {
          reject = rejectPromise;
        }),
    );
    const view = render(
      <Combobox defaultOpen>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            <Items />
            <ComboboxCreate minLength={2} onCreate={onCreate}>
              {({ query, pending, error }) => `Create ${query}${pending ? " pending" : ""}${error ? " failed" : ""}`}
            </ComboboxCreate>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );
    type(input(view.container), "k");
    expect(view.container.querySelector('[data-part="create"]')).toBeNull();
    type(input(view.container), "kiwi");
    const create = view.container.querySelector('[data-part="create"]') as HTMLElement;
    expect(create.textContent).toBe("Create kiwi");
    click(create);
    expect(onCreate).toHaveBeenCalledWith("kiwi");
    expect(create.textContent).toBe("Create kiwi pending");
    await act(async () => {
      reject?.(new Error("nope"));
    });
    expect(view.container.querySelector('[data-part="create"]')?.textContent).toBe("Create kiwi failed");
  });

  it("records a synchronous create failure", () => {
    const view = render(
      <Combobox defaultOpen defaultQuery="fig">
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxCreate
            onCreate={() => {
              throw new Error("bad");
            }}
          >
            {({ error }) => (error ? "failed" : "create")}
          </ComboboxCreate>
        </ComboboxContent>
      </Combobox>,
    );
    const create = view.container.querySelector('[data-part="create"]') as HTMLElement;
    click(create);
    expect(create.textContent).toBe("failed");
  });

  it("renders items from the items prop through a list render function", () => {
    const view = render(
      <Combobox items={["a", "b"]} emptyItems={["recent"]} defaultOpen>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            {({ items }) => (items as string[]).map((item) => <ComboboxItem key={item} value={item} />)}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>,
    );
    expect(options(view.container).map((el) => el.dataset.value)).toEqual(["recent"]);
    type(input(view.container), "a");
    expect(options(view.container).map((el) => el.dataset.value)).toEqual(["a"]);
  });
});

// What Listbox offers beyond its primitive on Solid: a read-only selection, the
// orientation marker, the highlight report, group headings, custom rows and
// the controller.

import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Listbox, createListboxController } from "../src/listbox";

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

const FRUIT = [
  { value: "apple", label: "Apple", group: "Pome" },
  { value: "pear", label: "Pear", group: "Pome" },
  { value: "plum", label: "Plum", group: "Drupe" },
  { value: "kiwi", label: "Kiwi", disabled: true },
];

function mount(node: () => JSX.Element): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  dispose = render(node, host);
  return document.querySelector<HTMLElement>('[role="listbox"]')!;
}

const key = (element: Element, name: string): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
};

describe("Listbox capabilities (Solid)", () => {
  it("capability(listbox.read-only) pins the selection and marks the list read-only", () => {
    const onChange = vi.fn();
    const root = mount(() => <Listbox label="Fruit" options={FRUIT} readOnly defaultValue="pear" onChange={onChange} />);
    expect(root.getAttribute("aria-readonly")).toBe("true");
    document.querySelector<HTMLElement>('[role="option"]')!.click();
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector('[role="option"][aria-selected="true"]')?.textContent).toContain("Pear");
  });

  it("capability(listbox.orientation) writes the axis on the root", () => {
    const root = mount(() => <Listbox label="Fruit" options={FRUIT} orientation="horizontal" />);
    expect(root.getAttribute("data-orientation")).toBe("horizontal");
  });

  it("capability(listbox.highlight) reports the row the keyboard moves to", () => {
    const onHighlight = vi.fn();
    const root = mount(() => <Listbox label="Fruit" options={FRUIT} onHighlight={onHighlight} />);
    key(root, "ArrowDown");
    expect(onHighlight).toHaveBeenLastCalledWith("pear", { index: 1 });
  });

  it("capability(listbox.groups) capability(listbox.items) renders group headings and custom rows with their state", () => {
    mount(() => (
      <Listbox
        label="Fruit"
        options={FRUIT}
        defaultValue="plum"
        indicator
        checkmark="●"
        groupLabel={(group) => `— ${group}`}
        item={(option, state) => `${option.label}${state.selected ? " (picked)" : ""}`}
      />
    ));
    const headings = [...document.querySelectorAll('[role="group"] > [data-part="label"]')];
    expect(headings.map((heading) => heading.textContent)).toEqual(["— Pome", "— Drupe"]);
    expect(headings[0]!.getAttribute("aria-hidden")).toBe("true");
    const plum = document.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')!;
    expect(plum.textContent).toContain("Plum (picked)");
    expect(plum.querySelector('[data-part="indicator"]')?.textContent).toBe("●");
  });

  it("capability(listbox.controller) the controller selects all, clears and focuses", async () => {
    const controller = createListboxController();
    const onChange = vi.fn();
    mount(() => <Listbox label="Fruit" options={FRUIT} multiple controller={controller} onChange={onChange} />);
    controller.selectAll();
    expect(controller.values()).toEqual(["apple", "pear", "plum"]);
    expect(onChange).toHaveBeenLastCalledWith(["apple", "pear", "plum"], expect.objectContaining({ reason: "imperative" }));
    controller.clear();
    expect(controller.values()).toEqual([]);
    controller.focus();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement?.getAttribute("role")).toBe("option");
  });
});

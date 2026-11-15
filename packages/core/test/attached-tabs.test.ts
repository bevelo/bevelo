import { afterEach, describe, expect, it } from "vite-plus/test";
import { attach } from "../src/attaching";
import { attachedTabs } from "../src/components/attached-tabs";

afterEach(() => {
  document.body.innerHTML = "";
});

const MARKUP = `
<div id="tabs" data-tabs>
  <div data-list>
    <button type="button" data-tab data-value="one">One</button>
    <button type="button" data-tab data-value="two">Two</button>
    <button type="button" data-tab data-value="three">Three</button>
  </div>
  <section data-tab-panel data-value="one"><p>First</p></section>
  <section data-tab-panel data-value="two"><p>Second</p></section>
  <section data-tab-panel data-value="three"><p>Third</p></section>
</div>`;

const DISABLED_MARKUP = `
<div id="tabs" data-tabs>
  <div data-list>
    <button type="button" data-tab data-value="one">One</button>
    <button type="button" data-tab data-value="two" aria-disabled="true">Two</button>
    <button type="button" data-tab data-value="three">Three</button>
  </div>
  <section data-tab-panel data-value="one"><p>First</p></section>
  <section data-tab-panel data-value="two"><p>Second</p></section>
  <section data-tab-panel data-value="three"><p>Third</p></section>
</div>`;

function setup(props: Record<string, unknown> = {}, markup = MARKUP) {
  document.body.innerHTML = markup;
  const root = document.querySelector<HTMLElement>("#tabs");
  if (!root) {
    throw new Error("test markup has no #tabs root");
  }
  const handle = attach(attachedTabs, { root, props });
  return { root, handle };
}

const tab = (root: HTMLElement, value: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-tab][data-value="${value}"]`) as HTMLElement;
const panel = (root: HTMLElement, value: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[data-tab-panel][data-value="${value}"]`) as HTMLElement;
const tabs = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("[data-tab]"),
];
const panels = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("[data-tab-panel]"),
];
const selectedValues = (root: HTMLElement): (string | null)[] =>
  tabs(root)
    .filter((element) => element.getAttribute("aria-selected") === "true")
    .map((element) => element.getAttribute("data-value"));
const tabbable = (root: HTMLElement): HTMLElement[] =>
  tabs(root).filter((element) => element.getAttribute("tabindex") === "0");

const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
};

const click = (element: Element): void => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

describe("attached tabs aria", () => {
  it("writes the tabs pattern onto host markup and wires generated ids", () => {
    const { root, handle } = setup();
    const list = root.querySelector<HTMLElement>("[data-list]")!;
    expect(list.getAttribute("role")).toBe("tablist");
    expect(list.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("data-orientation")).toBe("horizontal");

    expect(tab(root, "one").getAttribute("role")).toBe("tab");
    expect(tab(root, "one").getAttribute("aria-selected")).toBe("true");
    expect(tab(root, "one").getAttribute("data-state")).toBe("active");
    expect(tab(root, "two").getAttribute("aria-selected")).toBe("false");
    expect(tab(root, "two").getAttribute("data-state")).toBe("inactive");

    const firstPanel = panel(root, "one");
    expect(firstPanel.getAttribute("role")).toBe("tabpanel");
    expect(firstPanel.getAttribute("aria-labelledby")).toBe(tab(root, "one").id);
    expect(tab(root, "one").getAttribute("aria-controls")).toBe(firstPanel.id);
    expect(tab(root, "one").id).toBe("tabs-tab-0");
    expect(firstPanel.id).toBe("tabs-panel-0");
    expect(firstPanel.hidden).toBe(false);
    expect(firstPanel.getAttribute("data-state")).toBe("active");
    expect(panel(root, "two").hidden).toBe(true);
    expect(panel(root, "two").getAttribute("data-state")).toBe("inactive");
    handle.dispose();
  });

  it("keeps a host-provided id and uses it for the wiring", () => {
    const withIds = MARKUP.replace(
      'data-tab data-value="one"',
      'id="host-tab" data-tab data-value="one"',
    ).replace('data-tab-panel data-value="one"', 'id="host-panel" data-tab-panel data-value="one"');
    const { root, handle } = setup({}, withIds);
    expect(tab(root, "one").id).toBe("host-tab");
    expect(panel(root, "one").id).toBe("host-panel");
    expect(tab(root, "one").getAttribute("aria-controls")).toBe("host-panel");
    expect(panel(root, "one").getAttribute("aria-labelledby")).toBe("host-tab");
    expect(tab(root, "two").id).toBe("tabs-tab-1");
    handle.dispose();
  });

  it("uses an explicit data-tablist element when the host marks one", () => {
    const explicit = `
<div id="tabs" data-tabs>
  <div data-tablist>
    <button type="button" data-tab data-value="one">One</button>
  </div>
  <section data-tab-panel data-value="one"></section>
</div>`;
    const { root, handle } = setup({}, explicit);
    const list = root.querySelector<HTMLElement>("[data-tablist]")!;
    expect(list.getAttribute("role")).toBe("tablist");
    expect(list.getAttribute("aria-orientation")).toBe("horizontal");
    handle.dispose();
  });

  it("gives each unattached root its own generated ids", () => {
    document.body.innerHTML = `
      <div data-tabs><div><button data-tab data-value="a">A</button></div><section data-tab-panel data-value="a"></section></div>
      <div data-tabs><div><button data-tab data-value="a">A</button></div><section data-tab-panel data-value="a"></section></div>`;
    const roots = [...document.querySelectorAll<HTMLElement>("[data-tabs]")];
    const first = attach(attachedTabs, { root: roots[0]! });
    const second = attach(attachedTabs, { root: roots[1]! });
    const firstName = roots[0]!.querySelector<HTMLElement>("[data-tab]")!.id;
    const secondName = roots[1]!.querySelector<HTMLElement>("[data-tab]")!.id;
    expect(firstName).not.toBe("");
    expect(firstName).not.toBe(secondName);
    expect(roots[0]!.querySelector("[data-tab]")!.getAttribute("aria-controls")).toBe(
      roots[0]!.querySelector("[data-tab-panel]")!.id,
    );
    first.dispose();
    second.dispose();
  });
});

describe("attached tabs selection", () => {
  it("selects on click and reports once", () => {
    const changes: string[] = [];
    const { root, handle } = setup({ onValueChange: (value: string) => changes.push(value) });
    click(tab(root, "two"));
    expect(changes).toEqual(["two"]);
    expect(selectedValues(root)).toEqual(["two"]);
    expect(panel(root, "two").hidden).toBe(false);
    expect(panel(root, "one").hidden).toBe(true);
    click(tab(root, "two"));
    expect(changes).toEqual(["two"]);
    handle.dispose();
  });

  it("reports without applying while the host controls the value", () => {
    const changes: string[] = [];
    const { root, handle } = setup({
      value: "one",
      onValueChange: (value: string) => changes.push(value),
    });
    click(tab(root, "two"));
    expect(changes).toEqual(["two"]);
    expect(selectedValues(root)).toEqual(["one"]);
    expect(panel(root, "one").hidden).toBe(false);
    handle.update({ value: "two", onValueChange: (value: string) => changes.push(value) });
    expect(selectedValues(root)).toEqual(["two"]);
    expect(panel(root, "two").hidden).toBe(false);
    handle.dispose();
  });

  it("seeds the uncontrolled selection from defaultValue", () => {
    const { root, handle } = setup({ defaultValue: "three" });
    expect(selectedValues(root)).toEqual(["three"]);
    expect(panel(root, "three").hidden).toBe(false);
    handle.dispose();
  });

  it("refuses a disabled tab from a click and from the arrows", () => {
    const changes: string[] = [];
    const { root, handle } = setup(
      { onValueChange: (value: string) => changes.push(value) },
      DISABLED_MARKUP,
    );
    expect(tab(root, "two").getAttribute("aria-disabled")).toBe("true");
    expect(tab(root, "two").getAttribute("tabindex")).toBe("-1");
    click(tab(root, "two"));
    expect(changes).toEqual([]);
    expect(selectedValues(root)).toEqual(["one"]);
    press(tab(root, "one"), "ArrowRight");
    expect(document.activeElement).toBe(tab(root, "three"));
    expect(selectedValues(root)).toEqual(["three"]);
    handle.dispose();
  });
});

describe("attached tabs keyboard", () => {
  it("moves focus and selects with the arrows in automatic mode", () => {
    const { root, handle } = setup();
    tab(root, "one").focus();
    expect(press(tab(root, "one"), "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(tab(root, "two"));
    expect(selectedValues(root)).toEqual(["two"]);
    expect(tabbable(root)).toEqual([tab(root, "two")]);
    handle.dispose();
  });

  it("wraps at both ends", () => {
    const { root, handle } = setup({ defaultValue: "three" });
    tab(root, "three").focus();
    press(tab(root, "three"), "ArrowRight");
    expect(document.activeElement).toBe(tab(root, "one"));
    expect(selectedValues(root)).toEqual(["one"]);
    press(tab(root, "one"), "ArrowLeft");
    expect(document.activeElement).toBe(tab(root, "three"));
    handle.dispose();
  });

  it("moves only focus in manual mode and selects on Enter/Space", () => {
    const { root, handle } = setup({ activationMode: "manual" });
    tab(root, "one").focus();
    press(tab(root, "one"), "ArrowRight");
    expect(document.activeElement).toBe(tab(root, "two"));
    expect(selectedValues(root)).toEqual(["one"]);
    expect(press(tab(root, "two"), "Enter")).toBe(true);
    expect(selectedValues(root)).toEqual(["two"]);
    tab(root, "three").focus();
    expect(press(tab(root, "three"), " ")).toBe(true);
    expect(selectedValues(root)).toEqual(["three"]);
    handle.dispose();
  });

  it("goes to the ends with Home and End", () => {
    const { root, handle } = setup();
    tab(root, "one").focus();
    press(tab(root, "one"), "End");
    expect(document.activeElement).toBe(tab(root, "three"));
    expect(selectedValues(root)).toEqual(["three"]);
    press(tab(root, "three"), "Home");
    expect(document.activeElement).toBe(tab(root, "one"));
    expect(selectedValues(root)).toEqual(["one"]);
    handle.dispose();
  });

  it("uses Up/Down when vertical and leaves the horizontal arrows alone", () => {
    const { root, handle } = setup({ orientation: "vertical" });
    const list = root.querySelector<HTMLElement>("[data-list]")!;
    expect(list.getAttribute("aria-orientation")).toBe("vertical");
    expect(root.getAttribute("data-orientation")).toBe("vertical");
    tab(root, "one").focus();
    expect(press(tab(root, "one"), "ArrowRight")).toBe(false);
    expect(press(tab(root, "one"), "ArrowDown")).toBe(true);
    expect(document.activeElement).toBe(tab(root, "two"));
    expect(selectedValues(root)).toEqual(["two"]);
    handle.dispose();
  });

  it("keeps exactly one tabindex=0 and moves it to a clicked tab", () => {
    const { root, handle } = setup();
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)).toEqual([tab(root, "one")]);
    click(tab(root, "three"));
    expect(tabbable(root)).toHaveLength(1);
    expect(tabbable(root)).toEqual([tab(root, "three")]);
    handle.dispose();
  });
});

describe("attached tabs host changes", () => {
  it("picks up a tab and panel added after mount on update()", () => {
    const { root, handle } = setup();
    const added = document.createElement("button");
    added.type = "button";
    added.setAttribute("data-tab", "");
    added.setAttribute("data-value", "four");
    added.textContent = "Four";
    const addedPanel = document.createElement("section");
    addedPanel.setAttribute("data-tab-panel", "");
    addedPanel.setAttribute("data-value", "four");
    root.querySelector("[data-list]")!.append(added);
    root.append(addedPanel);

    handle.update();
    expect(added.getAttribute("role")).toBe("tab");
    expect(added.getAttribute("aria-selected")).toBe("false");
    expect(added.getAttribute("aria-controls")).toBe(addedPanel.id);
    expect(addedPanel.getAttribute("role")).toBe("tabpanel");
    expect(addedPanel.hidden).toBe(true);
    expect(panels(root)).toHaveLength(4);

    click(added);
    expect(selectedValues(root)).toEqual(["four"]);
    expect(addedPanel.hidden).toBe(false);
    handle.dispose();
  });

  it("restores every host attribute it wrote on dispose", () => {
    const { root, handle } = setup();
    const list = root.querySelector<HTMLElement>("[data-list]")!;
    const firstTab = tab(root, "one");
    const firstPanel = panel(root, "one");
    handle.dispose();

    expect(root.hasAttribute("data-orientation")).toBe(false);
    expect(list.hasAttribute("role")).toBe(false);
    expect(list.hasAttribute("aria-orientation")).toBe(false);
    expect(firstTab.hasAttribute("role")).toBe(false);
    expect(firstTab.hasAttribute("aria-selected")).toBe(false);
    expect(firstTab.hasAttribute("aria-controls")).toBe(false);
    expect(firstTab.hasAttribute("tabindex")).toBe(false);
    expect(firstTab.hasAttribute("id")).toBe(false);
    expect(firstPanel.hasAttribute("role")).toBe(false);
    expect(firstPanel.hasAttribute("aria-labelledby")).toBe(false);
    expect(firstPanel.hasAttribute("id")).toBe(false);
    expect(firstPanel.hidden).toBe(false);
  });

  it("stops handling events after dispose", () => {
    const changes: string[] = [];
    const { root, handle } = setup({ onValueChange: (value: string) => changes.push(value) });
    handle.dispose();
    click(tab(root, "two"));
    press(tab(root, "one"), "ArrowRight");
    expect(changes).toEqual([]);
  });
});

describe("attached tabs api", () => {
  it("selects through the api and reports the current value", () => {
    const changes: string[] = [];
    const { root, handle } = setup({ onValueChange: (value: string) => changes.push(value) });
    expect(handle.api.value()).toBe("one");
    handle.api.select("three");
    expect(changes).toEqual(["three"]);
    expect(handle.api.value()).toBe("three");
    expect(selectedValues(root)).toEqual(["three"]);
    handle.api.select("missing");
    expect(handle.api.value()).toBe("three");
    handle.api.refresh();
    expect(handle.api.value()).toBe("three");
    handle.dispose();
  });
});

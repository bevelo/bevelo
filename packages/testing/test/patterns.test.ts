// The APG runner, applied to real components.
//
// checkPattern existed and was tested, but no component was ever run through it:
// the pattern knowledge lived in each component's own test file, written as
// ad-hoc "press, settle, expect" statements. That is how a broken relationship
// (an `aria-controls` pointing at nothing) can sit under 2,600 passing tests.
//
// These tests state the contract as keys and expectations, so a failure names the
// keystroke that broke it. They are deliberately short: one sequence per pattern,
// the one a keyboard user actually relies on.

import { accordion, listbox, tabs } from "@ui-kit/core";
import type { AccordionItem, ListboxOption, TabItem } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { checkPattern } from "../src/pattern";
import { mount } from "../src/mount";

afterEach(() => {
  document.body.innerHTML = "";
});

const tabItems: TabItem[] = [
  { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
  { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
  { value: "three", label: "Three", content: [{ tag: "p", children: ["Third"] }] },
];

describe("tabs, as an APG sequence", () => {
  it("moves with arrows, wraps, and jumps with Home and End", () => {
    const instance = mount(tabs, { id: "pattern-tabs", items: tabItems, label: "Sections" });
    const first = instance.root.querySelector<HTMLElement>('[role="tab"]');
    first?.focus();

    const report = checkPattern(instance.root, [
      // Automatic activation: moving focus selects, so aria-selected follows the
      // key, and the tab stop moves with it.
      { key: "ArrowRight", expect: { role: "tab", name: "Two", selected: true } },
      { key: "ArrowRight", expect: { role: "tab", name: "Three", selected: true } },
      // Wrapping is part of the pattern, not an extra.
      { key: "ArrowRight", expect: { role: "tab", name: "One", selected: true } },
      { key: "ArrowLeft", expect: { role: "tab", name: "Three", selected: true } },
      { key: "Home", expect: { role: "tab", name: "One", selected: true } },
      { key: "End", expect: { role: "tab", name: "Three", selected: true } },
    ]);

    expect(report.keys).toHaveLength(6);
    // Exactly one tab stop, and it is the selected tab.
    const stops = [...instance.root.querySelectorAll<HTMLElement>('[role="tab"]')].filter(
      (tab) => tab.getAttribute("tabindex") === "0",
    );
    expect(stops).toHaveLength(1);
    expect(stops[0]?.textContent).toBe("Three");
    instance.dispose();
  });

  it("leaves every tab pointing at a panel that exists", () => {
    const instance = mount(tabs, { id: "pattern-panels", items: tabItems });
    for (const tab of instance.root.querySelectorAll<HTMLElement>('[role="tab"]')) {
      const controls = tab.getAttribute("aria-controls");
      expect(controls).not.toBeNull();
      expect(instance.root.querySelector(`#${controls}`)?.getAttribute("role")).toBe("tabpanel");
    }
    instance.dispose();
  });
});

const accordionItems: AccordionItem[] = [
  { value: "shipping", label: "Shipping", content: [{ tag: "p", children: ["Two days"] }] },
  { value: "returns", label: "Returns", content: [{ tag: "p", children: ["Thirty days"] }] },
];

describe("accordion, as an APG sequence", () => {
  it("moves between headers and opens the one it lands on", () => {
    const instance = mount(accordion, { id: "pattern-accordion", items: accordionItems });
    instance.root.querySelector<HTMLElement>("button")?.focus();

    const report = checkPattern(instance.root, [
      { key: "ArrowDown", expect: { role: "button", name: "Returns", expanded: false } },
      // Enter on a header opens its region, and the header reports it.
      { key: "Enter", expect: { role: "button", name: "Returns", expanded: true } },
      { key: "ArrowUp", expect: { role: "button", name: "Shipping", expanded: false } },
      { key: "End", expect: { role: "button", name: "Returns", expanded: true } },
      { key: "Home", expect: { role: "button", name: "Shipping", expanded: false } },
    ]);

    expect(report.keys).toEqual(["ArrowDown", "Enter", "ArrowUp", "End", "Home"]);
    instance.dispose();
  });
});

const listboxOptions: ListboxOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry", disabled: true },
  { value: "date", label: "Date" },
];

describe("listbox, as an APG sequence", () => {
  it("moves the active row with arrows, skipping disabled rows, and selects", () => {
    const instance = mount(listbox, {
      id: "pattern-listbox",
      label: "Fruit",
      options: listboxOptions,
    });
    instance.root.focus();

    const report = checkPattern(instance.root, [
      { key: "ArrowDown" },
      { key: "ArrowDown" },
      // "cherry" is disabled: the next press has to land on "date".
      { key: "ArrowDown", expect: { activeDescendant: { role: "option", name: "Date" } } },
      { key: "ArrowUp", expect: { activeDescendant: { role: "option", name: "Banana" } } },
      { key: "Home", expect: { activeDescendant: { role: "option", name: "Apple" } } },
      { key: "End", expect: { activeDescendant: { role: "option", name: "Date" } } },
    ]);

    expect(report.steps).toBe(6);
    // The active row is the one aria-activedescendant resolves to, so a screen
    // reader hears the same row the expectation checked.
    const active = instance.root.getAttribute("aria-activedescendant");
    expect(active).not.toBeNull();
    expect(instance.root.querySelector(`#${active}`)?.textContent).toContain("Date");
    instance.dispose();
  });
});

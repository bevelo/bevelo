import { checkbox, tabs } from "@ui-kit/core";
import type { TabItem } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { mount } from "../src/mount";
import { checkPattern, PatternError } from "../src/pattern";

afterEach(() => {
  document.body.innerHTML = "";
});

const items: TabItem[] = [
  { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
  { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
  { value: "three", label: "Three" },
];

function patternFailure(run: () => unknown): PatternError {
  try {
    run();
  } catch (error) {
    if (error instanceof PatternError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected checkPattern to throw");
}

describe("checkPattern", () => {
  it("runs an APG tab sequence and asserts the focus and selection after each key", () => {
    const mounted = mount(tabs, { id: "t", items });
    mounted.get("tab", "One").focus();

    const report = checkPattern(mounted.root, [
      { key: "ArrowRight", expect: { role: "tab", name: "Two", selected: true } },
      { key: "ArrowRight", expect: { role: "tab", name: "Three", selected: true } },
      { key: "Home", expect: { role: "tab", name: "One", selected: true } },
    ]);

    expect(report).toEqual({
      steps: 3,
      keys: ["ArrowRight", "ArrowRight", "Home"],
    });
  });

  it("waits for activation in manual mode and asserts through Enter", () => {
    const mounted = mount(tabs, { id: "t", items, activationMode: "manual" });
    mounted.get("tab", "One").focus();

    checkPattern(mounted.root, [
      { key: "ArrowRight", expect: { role: "tab", name: "Two", selected: false } },
      { key: "Enter", expect: { role: "tab", name: "Two", selected: true } },
      { key: " ", expect: { role: "tab", name: "Two", selected: true } },
    ]);
  });

  it("reports the number of the first failing step", () => {
    const mounted = mount(tabs, { id: "t", items });
    mounted.get("tab", "One").focus();

    const error = patternFailure(() =>
      checkPattern(mounted.root, [
        { key: "ArrowRight" },
        { key: "ArrowRight", expect: { name: "One" } },
      ]),
    );

    expect(error.step).toBe(2);
    expect(error.key).toBe("ArrowRight");
    expect(error.message).toMatch(/step 2/u);
    expect(error.message).toMatch(/expected focused element to be named "One"/u);
  });

  it("fails a step that starts with nothing focused instead of dispatching to the body", () => {
    const mounted = mount(checkbox, { renderAsButton: true, label: "Accept" });
    mounted.root.blur();

    const error = patternFailure(() => checkPattern(mounted.root, [{ key: " " }]));
    expect(error.step).toBe(1);
    expect(error.message).toMatch(/nothing is focused/u);
  });

  it("dispatches to an explicit target when the sequence starts outside focus", () => {
    const mounted = mount(tabs, { id: "t", items });

    checkPattern(mounted.root, [
      {
        key: "ArrowRight",
        target: '[role="tab"][data-value="one"]',
        expect: { role: "tab", name: "Two" },
      },
    ]);
  });

  it("asserts checked and exact attributes on a focused checkbox", () => {
    // The row is the component's label now, so the pattern runs on the control
    // inside it — the element that owns role, tab stop and keyboard handling.
    const mounted = mount(checkbox, { renderAsButton: true, label: "Accept" });
    const control = mounted.get("checkbox");
    control.focus();

    checkPattern(control, [
      {
        key: " ",
        expect: {
          role: "checkbox",
          name: "Accept",
          checked: true,
          attrs: { "aria-checked": "true" },
        },
      },
      {
        key: " ",
        expect: {
          role: "checkbox",
          name: "Accept",
          checked: false,
          attrs: { "aria-checked": "false" },
        },
      },
    ]);
  });

  it("passes modifiers through the KeyboardEvent", () => {
    const mounted = mount(tabs, { id: "t", items });
    mounted.get("tab", "One").focus();

    checkPattern(mounted.root, [
      {
        key: "ArrowRight",
        init: { shiftKey: true },
        expect: { role: "tab", name: "Two" },
      },
    ]);
  });

  it("rejects a target outside the root", () => {
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.append(outside);
    outside.focus();

    const mounted = mount(tabs, { id: "t", items });
    const error = patternFailure(() =>
      checkPattern(mounted.root, [{ key: "Enter", target: outside }]),
    );
    expect(error.step).toBe(1);
    expect(error.message).toMatch(/outside the root/u);
  });

  it("returns a report for an empty sequence", () => {
    expect(checkPattern(document.body, [])).toEqual({ steps: 0, keys: [] });
  });
});

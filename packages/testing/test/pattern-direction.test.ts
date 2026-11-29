// Tests for checkPattern and checkDirection using fabricated widgets.
import { describe, expect, it } from "vite-plus/test";
import { checkDirection } from "../src/direction";
import { PatternError, checkPattern } from "../src/pattern";

interface WidgetProps {
  readonly values: readonly string[];
}

/** A roving-tabindex listbox whose horizontal arrows respect dir. */
function createWidget(props: WidgetProps = { values: ["alpha", "beta", "gamma"] }) {
  let values = [...props.values];
  let index = 0;
  const element = document.createElement("div");
  element.setAttribute("role", "listbox");

  const render = (): void => {
    element.innerHTML = "";
    for (const [position, value] of values.entries()) {
      const item = document.createElement("div");
      item.setAttribute("role", "option");
      item.setAttribute("data-value", value);
      item.setAttribute("tabindex", position === index ? "0" : "-1");
      item.setAttribute("aria-selected", position === index ? "true" : "false");
      item.id = `opt-${value}`;
      item.textContent = value;
      element.append(item);
    }
  };

  const move = (delta: number): void => {
    index = Math.min(values.length - 1, Math.max(0, index + delta));
    render();
    (element.children[index] as HTMLElement).focus();
  };

  element.addEventListener("keydown", (event) => {
    const rtl = document.documentElement.getAttribute("dir") === "rtl";
    if (event.key === (rtl ? "ArrowLeft" : "ArrowRight")) {
      event.preventDefault();
      move(1);
    } else if (event.key === (rtl ? "ArrowRight" : "ArrowLeft")) {
      event.preventDefault();
      move(-1);
    } else if (event.key === "End") {
      event.preventDefault();
      index = values.length - 1;
      render();
      (element.children[index] as HTMLElement).focus();
    }
  });

  render();

  return {
    element,
    api: {
      get index() {
        return index;
      },
    },
    update(next: WidgetProps) {
      values = [...next.values];
      index = 0;
      render();
    },
    dispose() {
      element.remove();
    },
  };
}

function renderIntoDocument(props?: WidgetProps): HTMLElement {
  const instance = createWidget(props);
  document.body.append(instance.element);
  return instance.element;
}

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("dir");
});

import { afterEach } from "vite-plus/test";

describe("checkPattern", () => {
  it("runs a sequence and reports the keys", () => {
    const root = renderIntoDocument();
    (root.querySelector("[data-value='alpha']") as HTMLElement).focus();
    const report = checkPattern(root, [
      { key: "ArrowRight", expect: { role: "option", name: "beta", selected: true } },
      { key: "ArrowRight", expect: { name: "gamma", text: "gamma" } },
      { key: "ArrowLeft", expect: { name: "beta" } },
    ]);
    expect(report.steps).toBe(3);
    expect(report.keys).toEqual(["ArrowRight", "ArrowRight", "ArrowLeft"]);
  });

  it("supports explicit targets and keyboard init", () => {
    const root = renderIntoDocument();
    const report = checkPattern(root, [
      { key: "ArrowRight", target: "[data-value='alpha']", expect: { name: "beta" } },
      { key: "End", init: { ctrlKey: true }, expect: { name: "gamma" } },
    ]);
    expect(report.steps).toBe(2);
  });

  it("checks boolean states, attrs and disabled semantics", () => {
    const root = renderIntoDocument();
    (root.querySelector("[data-value='alpha']") as HTMLElement).focus();
    checkPattern(root, [
      {
        key: "ArrowRight",
        expect: {
          selected: true,
          expanded: false,
          disabled: false,
          attrs: { tabindex: "0", "aria-selected": "true", "data-value": "beta", hidden: null },
        },
      },
    ]);
  });

  it("resolves aria-activedescendant expectations", () => {
    const root = document.createElement("div");
    const input = document.createElement("input");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-activedescendant", "row-2");
    const row = document.createElement("div");
    row.id = "row-2";
    row.setAttribute("role", "option");
    row.textContent = "second";
    root.append(input, row);
    document.body.append(root);
    input.focus();
    input.addEventListener("keydown", () => undefined);
    checkPattern(root, [
      { key: "ArrowDown", expect: { activeDescendant: { role: "option", name: "second", text: "second" } } },
    ]);
  });

  it("fails with the step number when an expectation disagrees", () => {
    const root = renderIntoDocument();
    (root.querySelector("[data-value='alpha']") as HTMLElement).focus();
    try {
      checkPattern(root, [
        { key: "ArrowRight", expect: { name: "beta" } },
        { key: "ArrowRight", expect: { name: "alpha" } },
      ]);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(PatternError);
      const failure = error as PatternError;
      expect(failure.step).toBe(2);
      expect(failure.key).toBe("ArrowRight");
      expect(failure.message).toContain('step 2');
    }
  });

  it("fails when nothing is focused and no target is given", () => {
    const root = renderIntoDocument();
    (document.activeElement as HTMLElement | null)?.blur?.();
    expect(() => checkPattern(root, [{ key: "x" }])).toThrowError(/nothing is focused/);
  });

  it("fails when a target matches nothing or sits outside the root", () => {
    const root = renderIntoDocument();
    expect(() => checkPattern(root, [{ key: "x", target: ".nope" }])).toThrowError(
      /no element matches/,
    );
    const outsider = document.createElement("button");
    document.body.append(outsider);
    expect(() => checkPattern(root, [{ key: "x", target: outsider }])).toThrowError(
      /outside the root/,
    );
  });

  it("fails a dangling activedescendant rather than passing unchecked", () => {
    const root = document.createElement("div");
    const input = document.createElement("input");
    input.setAttribute("aria-activedescendant", "ghost");
    root.append(input);
    document.body.append(root);
    input.focus();
    expect(() =>
      checkPattern(root, [{ key: "x", expect: { activeDescendant: {} } }]),
    ).toThrowError(/does not resolve/);
    input.removeAttribute("aria-activedescendant");
    expect(() =>
      checkPattern(root, [{ key: "x", expect: { activeDescendant: {} } }]),
    ).toThrowError(/name an aria-activedescendant/);
  });

  it("reports role, checked and pressed mismatches", () => {
    const root = document.createElement("div");
    const box = document.createElement("div");
    box.setAttribute("role", "checkbox");
    box.setAttribute("aria-checked", "mixed");
    box.tabIndex = 0;
    root.append(box);
    document.body.append(root);
    box.focus();
    checkPattern(root, [{ key: "x", expect: { checked: "mixed" } }]);
    expect(() => checkPattern(root, [{ key: "x", expect: { checked: true } }])).toThrowError(
      /aria-checked/,
    );
    expect(() => checkPattern(root, [{ key: "x", expect: { role: "switch" } }])).toThrowError(
      /role "switch"/,
    );
    const toggle = document.createElement("button");
    toggle.setAttribute("aria-pressed", "mixed");
    root.append(toggle);
    toggle.focus();
    checkPattern(root, [{ key: "x", expect: { pressed: "mixed" } }]);
    toggle.setAttribute("aria-pressed", "true");
    expect(() => checkPattern(root, [{ key: "x", expect: { pressed: false } }])).toThrowError(
      /aria-pressed/,
    );
    expect(() => checkPattern(root, [{ key: "x", expect: { pressed: "mixed" } }])).toThrowError(
      /mixed/,
    );
  });
});

describe("checkDirection", () => {
  it("passes a widget whose arrows mirror in RTL", () => {
    const report = checkDirection(createWidget, { values: ["alpha", "beta", "gamma"] });
    expect(report.forward.ltr).toBe(report.mirrored.rtl);
    expect(report.mirrored.ltr).toBe(report.forward.rtl);
    expect(document.documentElement.getAttribute("dir")).toBeNull();
  });

  it("honours custom keys, selectors and readers", () => {
    const report = checkDirection(
      createWidget,
      { values: ["alpha", "beta", "gamma"] },
      { key: "ArrowRight", mirrored: "ArrowLeft", selector: '[role="option"]' },
    );
    expect(report.forward.ltr).toBe("gamma");
  });

  it("fails a widget that ignores dir", () => {
    function createLtrOnly(props: WidgetProps = { values: [] }) {
      const base = createWidget(props);
      const clone = base.element.cloneNode(false) as HTMLElement;
      void clone;
      // Rebuild with LTR-only arrows.
      const element = document.createElement("div");
      element.setAttribute("role", "listbox");
      let index = 0;
      const values = [...props.values];
      const render = (): void => {
        element.innerHTML = "";
        for (const [position, value] of values.entries()) {
          const item = document.createElement("div");
          item.setAttribute("role", "option");
          item.setAttribute("data-value", value);
          item.setAttribute("tabindex", position === index ? "0" : "-1");
          item.textContent = value;
          element.append(item);
        }
      };
      element.addEventListener("keydown", (event) => {
        if (event.key === "ArrowRight") {
          index = Math.min(values.length - 1, index + 1);
          render();
          (element.children[index] as HTMLElement).focus();
        } else if (event.key === "ArrowLeft") {
          index = Math.max(0, index - 1);
          render();
          (element.children[index] as HTMLElement).focus();
        }
      });
      render();
      return { element, api: {}, update: () => undefined, dispose: () => element.remove() };
    }
    expect(() => checkDirection(createLtrOnly, { values: ["a", "b", "c"] })).toThrowError(/checkDirection found \d+ problem/);
  });

  it("fails when the arrows move nothing at all", () => {
    function createStatic() {
      const element = document.createElement("div");
      element.innerHTML = `<div role="option" tabindex="0" data-value="a">a</div><div role="option" tabindex="-1" data-value="b">b</div>`;
      return { element, api: {}, update: () => undefined, dispose: () => element.remove() };
    }
    expect(() => checkDirection(createStatic, {})).toThrowError(/moved nothing/);
  });

  it("fails when no item matches the selector", () => {
    function createBare() {
      const element = document.createElement("div");
      element.textContent = "nothing here";
      return { element, api: {}, update: () => undefined, dispose: () => element.remove() };
    }
    expect(() => checkDirection(createBare, {})).toThrowError(/no item matches/);
  });
});

// Tests for mount(), checkAria, accessibleName and accessibleRole using a
// fabricated component instance in the MountableInstance shape.
import { describe, expect, it, vi } from "vite-plus/test";
import {
  AriaError,
  accessibleName,
  accessibleRole,
  checkAria,
} from "../src/aria";
import { mount } from "../src/mount";

interface WidgetProps {
  readonly values: readonly string[];
}

/** A roving-tabindex listbox in the instance shape mount() expects. Horizontal
 * arrows respect dir, which also makes it usable from the direction tests. */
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
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    if (event.key === forward) {
      event.preventDefault();
      move(1);
    } else if (event.key === backward) {
      event.preventDefault();
      move(-1);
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
    dispose: vi.fn(),
  };
}

function mountWidget(props?: WidgetProps) {
  return mount(createWidget, props ?? { values: ["alpha", "beta", "gamma"] });
}

describe("mount", () => {
  it("exposes the component root, instance and api", () => {
    const mounted = mountWidget();
    expect(mounted.root.getAttribute("role")).toBe("listbox");
    expect(mounted.instance.element).toBe(mounted.root);
    expect(mounted.api.index).toBe(0);
    expect(document.body.contains(mounted.root)).toBe(true);
    mounted.dispose();
  });

  it("query and queryAll scope to the root", () => {
    const mounted = mountWidget();
    expect(mounted.queryAll('[role="option"]')).toHaveLength(3);
    expect(mounted.query("[data-value='beta']")?.textContent).toBe("beta");
    expect(mounted.query("missing")).toBeNull();
    mounted.dispose();
  });

  it("get finds by role, and by role plus accessible name", () => {
    const mounted = mountWidget();
    expect(mounted.get("option").textContent).toBe("alpha");
    expect(mounted.get("option", "gamma").textContent).toBe("gamma");
    expect(() => mounted.get("tab")).toThrowError(/no element has role "tab".*listbox/s);
    expect(() => mounted.get("option", "delta")).toThrowError(
      /no "option" named "delta".*Available/s,
    );
    mounted.dispose();
  });

  it("press dispatches a cancelable keydown and returns the event", () => {
    const mounted = mountWidget();
    mounted.get("option", "alpha").focus();
    const event = mounted.press("ArrowRight");
    expect(event.key).toBe("ArrowRight");
    expect(event.defaultPrevented).toBe(true);
    expect(mounted.api.index).toBe(1);
    mounted.dispose();
  });

  it("press resolves string targets and rejects unknown selectors", () => {
    const mounted = mountWidget();
    const event = mounted.press("ArrowRight", "[data-value='alpha']");
    expect(event.bubbles).toBe(true);
    expect(() => mounted.press("x", ".nothing")).toThrowError(/no element matches/);
    mounted.dispose();
  });

  it("click clicks the root by default or a resolved target", () => {
    const mounted = mountWidget();
    const clicks: string[] = [];
    mounted.root.addEventListener("click", () => clicks.push("root"));
    mounted.click();
    expect(clicks).toEqual(["root"]);
    mounted.click("[data-value='beta']");
    expect(clicks).toHaveLength(2);
    mounted.dispose();
  });

  it("update forwards props and settles", () => {
    const mounted = mountWidget();
    mounted.update({ values: ["one", "two"] });
    expect(mounted.queryAll('[role="option"]')).toHaveLength(2);
    mounted.dispose();
  });

  it("html returns the root markup", () => {
    const mounted = mountWidget();
    expect(mounted.html()).toContain('role="listbox"');
    mounted.dispose();
  });

  it("dispose is idempotent and blocks later interactions", () => {
    const mounted = mountWidget();
    mounted.dispose();
    mounted.dispose();
    expect(mounted.instance.dispose).toHaveBeenCalledTimes(1);
    expect(document.body.contains(mounted.root)).toBe(false);
    expect(() => mounted.press("x")).toThrowError(/after dispose/);
    expect(() => mounted.click()).toThrowError(/after dispose/);
    expect(() => mounted.update({ values: [] })).toThrowError(/after dispose/);
  });

  it("a caller-provided container survives dispose", () => {
    const container = document.createElement("section");
    document.body.append(container);
    const mounted = mount(createWidget, { values: ["a", "b", "c"] }, { container });
    expect(container.contains(mounted.root)).toBe(true);
    mounted.dispose();
    expect(container.isConnected).toBe(true);
    container.remove();
  });
});

describe("accessibleRole and accessibleName", () => {
  it("reads explicit roles over implicit ones", () => {
    const button = document.createElement("button");
    expect(accessibleRole(button)).toBe("button");
    button.setAttribute("role", "switch");
    expect(accessibleRole(button)).toBe("switch");
  });

  it("reads implicit roles for anchors, inputs and headings", () => {
    const anchor = document.createElement("a");
    anchor.href = "https://example.com";
    expect(accessibleRole(anchor)).toBe("link");
    const input = document.createElement("input");
    input.type = "checkbox";
    expect(accessibleRole(input)).toBe("checkbox");
    const heading = document.createElement("h2");
    expect(accessibleRole(heading)).toBe("heading");
  });

  it("names elements from aria-label, then content", () => {
    const button = document.createElement("button");
    button.textContent = "Save";
    expect(accessibleName(button)).toBe("Save");
    button.setAttribute("aria-label", "Save document");
    expect(accessibleName(button)).toBe("Save document");
  });

  it("names elements from aria-labelledby resolution", () => {
    const label = document.createElement("span");
    label.id = "the-label";
    label.textContent = "Chooser";
    const div = document.createElement("div");
    div.setAttribute("aria-labelledby", "the-label");
    document.body.append(label, div);
    expect(accessibleName(div)).toBe("Chooser");
    label.remove();
    div.remove();
  });
});

describe("checkAria", () => {
  it("passes a clean tree and reports ok", () => {
    const mounted = mountWidget();
    const report = checkAria(mounted.root, [
      { selector: '[role="option"]', role: "option", count: 3 },
    ]);
    expect(report.ok).toBe(true);
    expect(report.problems).toHaveLength(0);
    mounted.dispose();
  });

  it("flags duplicate ids", () => {
    const root = document.createElement("div");
    root.innerHTML = `<span id="x"></span><span id="x"></span>`;
    expect(() => checkAria(root)).toThrowError(AriaError);
    try {
      checkAria(root);
    } catch (error) {
      const report = (error as AriaError).report;
      expect(report.ok).toBe(false);
      expect(report.problems[0]?.code).toBe("duplicate-id");
      expect(report.problems[0]?.message).toContain('duplicate id "x"');
    }
  });

  it("flags dangling and empty references", () => {
    const root = document.createElement("div");
    const dangling = document.createElement("button");
    dangling.setAttribute("aria-labelledby", "ghost");
    const empty = document.createElement("button");
    empty.setAttribute("aria-describedby", "  ");
    root.append(dangling, empty);
    document.body.append(root);
    let codes: string[] = [];
    try {
      checkAria(root);
    } catch (error) {
      codes = (error as AriaError).report.problems.map((problem) => problem.code);
    }
    expect(codes).toContain("dangling-reference");
    expect(codes).toContain("empty-reference");
    root.remove();
  });

  it("flags focusable elements inside aria-hidden subtrees", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div aria-hidden="true"><button>hidden</button></div>`;
    document.body.append(root);
    let codes: string[] = [];
    try {
      checkAria(root);
    } catch (error) {
      codes = (error as AriaError).report.problems.map((problem) => problem.code);
    }
    expect(codes).toContain("hidden-focusable");
    root.remove();
  });

  it("checks role, name and attribute expectations per selector", () => {
    const mounted = mountWidget();
    expect(() =>
      checkAria(mounted.root, [{ selector: '[role="option"]', role: "tab" }]),
    ).toThrowError(/role/);
    expect(() =>
      checkAria(mounted.root, [{ selector: '[role="option"]', name: "alpha" }]),
    ).toThrowError(/name/);
    expect(() =>
      checkAria(mounted.root, [
        { selector: '[role="option"]', attrs: { "aria-posinset": "1" } },
      ]),
    ).toThrowError(/aria-posinset/);
    mounted.dispose();
  });

  it("enforces exact counts and at-least-one matching", () => {
    const mounted = mountWidget();
    expect(() =>
      checkAria(mounted.root, [{ selector: '[role="option"]', count: 2 }]),
    ).toThrowError(/expected 2 match/);
    expect(() => checkAria(mounted.root, [{ selector: ".never" }])).toThrowError(
      /matches|no element/i,
    );
    mounted.dispose();
  });

  it("checks the roving tab stop invariant", () => {
    const mounted = mountWidget();
    const good = checkAria(mounted.root, [], { tabStop: '[role="option"]' });
    expect(good.ok).toBe(true);
    // Two tab stops: the group can be entered twice.
    mounted.query("[data-value='beta']")?.setAttribute("tabindex", "0");
    expect(() => checkAria(mounted.root, [], { tabStop: '[role="option"]' })).toThrowError(
      /tab/,
    );
    mounted.dispose();
    // Zero tab stops: the group cannot be entered at all.
    const broken = document.createElement("div");
    broken.innerHTML = `<div role="option" tabindex="-1">a</div>`;
    expect(() => checkAria(broken, [], { tabStop: '[role="option"]' })).toThrowError(/tab/);
  });

  it("accepts null attrs as required-absent", () => {
    const mounted = mountWidget();
    const report = checkAria(mounted.root, [
      { selector: '[role="option"]', attrs: { "aria-selected": null } },
    ]);
    expect(report.ok).toBe(true);
    mounted.get("option", "alpha").setAttribute("aria-selected", "true");
    expect(() =>
      checkAria(mounted.root, [{ selector: '[data-value="alpha"]', attrs: { "aria-selected": null } }]),
    ).toThrowError(/aria-selected/);
    mounted.dispose();
  });
});

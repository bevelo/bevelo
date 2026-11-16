import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { stepIndexOf, stepStateAt, steps } from "../src/components/steps";
import type { StepItem } from "../src/components/steps";

afterEach(() => {
  document.body.innerHTML = "";
});

const items: StepItem[] = [
  { id: "account", label: "Account" },
  { id: "plan", label: "Plan", description: "Pick one" },
  { id: "pay", label: "Payment" },
];

function mount(options: Parameters<typeof steps>[0] = {}) {
  const instance = steps(options);
  document.body.append(instance.element);
  return instance;
}

describe("step state", () => {
  it("derives complete, current and upcoming from where the user is", () => {
    expect(stepIndexAt("plan")).toBe(1);
    expect(stepStateAt(0, 1)).toBe("complete");
    expect(stepStateAt(1, 1)).toBe("current");
    expect(stepStateAt(2, 1)).toBe("upcoming");
  });

  it("treats a current id that is not in the list as no progress at all", () => {
    expect(stepStateAt(0, -1)).toBe("upcoming");
    expect(stepStateAt(2, -1)).toBe("upcoming");
  });

  function stepIndexAt(id: string): number {
    return stepIndexOf(items, id);
  }
});

describe("steps", () => {
  it("renders a labelled list with the current step marked", () => {
    const element = mount({ items, current: "plan" }).element;
    expect(element.getAttribute("aria-label")).toBe("Steps");
    expect(element.querySelectorAll("li")).toHaveLength(3);
    const rows = element.querySelectorAll("[data-slot=steps-step]");
    expect(rows[0]?.getAttribute("data-state")).toBe("complete");
    expect(rows[1]?.getAttribute("data-state")).toBe("current");
    expect(rows[1]?.getAttribute("aria-current")).toBe("step");
    expect(rows[2]?.hasAttribute("aria-current")).toBe(false);
    expect(rows[0]?.querySelector("[data-slot=steps-indicator]")?.textContent).toBe("1");
  });

  it("renders no buttons when no step can be selected", () => {
    const element = mount({ items, current: "plan" }).element;
    expect(element.querySelectorAll("button")).toHaveLength(0);
    expect(element.querySelector("[data-slot=steps-description]")?.textContent).toBe("Pick one");
  });

  it("makes steps buttons when the host can be told, and reports the id", () => {
    const onSelect = vi.fn();
    const element = mount({ items, current: "account", onSelect }).element;
    const buttons = element.querySelectorAll<HTMLButtonElement>("button[data-slot=steps-step]");
    expect(buttons).toHaveLength(3);
    buttons[2]?.click();
    expect(onSelect).toHaveBeenCalledWith("pay");
  });

  it("does not report a disabled step", () => {
    const onSelect = vi.fn();
    const locked: StepItem[] = [{ id: "a", label: "A" }, { id: "b", label: "B", disabled: true }];
    const element = mount({ items: locked, current: "a", onSelect }).element;
    const disabled = element.querySelector<HTMLButtonElement>("button[disabled]");
    expect(disabled?.getAttribute("aria-disabled")).toBe("true");
    disabled?.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("reports its orientation and drops an empty name", () => {
    expect(mount({ items, orientation: "vertical" }).element.getAttribute("data-orientation")).toBe(
      "vertical",
    );
    expect(mount({ items, label: "" }).element.hasAttribute("aria-label")).toBe(false);
  });
});

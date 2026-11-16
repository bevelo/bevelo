import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { inputGroup } from "../src/components/input-group";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof inputGroup>[0] = {}) {
  const instance = inputGroup(options);
  document.body.append(instance.element);
  settle();
  return instance;
}

describe("input-group", () => {
  it("is a named group that lays out the host's control", () => {
    const instance = mount({ label: "Amount", children: [{ tag: "input" }] });
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("group");
    expect(element.getAttribute("aria-label")).toBe("Amount");
    const slot = element.querySelector("[data-slot=content]");
    expect(instance.slots?.content).toBe(slot);
    // The control region takes no box, so the host's input is laid out as a
    // direct child of the group.
    const region = element.querySelector("[data-slot=input-group-control]");
    expect(region?.getAttribute("style")).toContain("display: contents");
    expect(element.querySelector("input")?.parentElement).toBe(region);
  });

  it("renders an addon only where the host asked for one", () => {
    const bare = mount().element;
    expect(bare.querySelectorAll("[data-slot=input-group-addon]")).toHaveLength(0);
    const full = mount({ addonStart: "$", addonEnd: "USD" }).element;
    const addons = full.querySelectorAll("[data-slot=input-group-addon]");
    expect(addons).toHaveLength(2);
    expect(addons[0]?.getAttribute("data-align")).toBe("inline-start");
    expect(addons[1]?.getAttribute("data-align")).toBe("inline-end");
  });

  it("renders no trailing button until it has one", () => {
    expect(mount().element.querySelector("button")).toBeNull();
    const withButton = mount({ buttonLabel: "Go" });
    const button = withButton.element.querySelector("button");
    expect(button?.textContent).toBe("Go");
  });

  it("reports one press from the trailing button", () => {
    const onButtonClick = vi.fn();
    const instance = mount({ buttonLabel: "Search", onButtonClick });
    instance.element.querySelector<HTMLButtonElement>("button")?.click();
    expect(onButtonClick).toHaveBeenCalledTimes(1);
  });

  it("adds and removes the button as the label changes", () => {
    const instance = mount({ buttonLabel: "Go" });
    expect(instance.element.querySelector("button")).not.toBeNull();
    instance.update({ buttonLabel: "" });
    settle();
    expect(instance.element.querySelector("button")).toBeNull();
    instance.update({ buttonLabel: "Run" });
    settle();
    expect(instance.element.querySelector("button")?.textContent).toBe("Run");
  });

  it("disables the button with the group and reports the state", () => {
    const onButtonClick = vi.fn();
    const element = mount({ buttonLabel: "Go", disabled: true, onButtonClick }).element;
    expect(element.hasAttribute("data-disabled")).toBe(true);
    const button = element.querySelector<HTMLButtonElement>("button");
    expect(button?.hasAttribute("disabled")).toBe(true);
    button?.click();
    expect(onButtonClick).not.toHaveBeenCalled();
  });

  it("marks an invalid group", () => {
    expect(mount({ invalid: true }).element.hasAttribute("data-invalid")).toBe(true);
  });
});

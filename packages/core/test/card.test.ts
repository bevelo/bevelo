import { afterEach, describe, expect, it } from "vite-plus/test";
import { card } from "../src/components/card";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof card>[0] = {}) {
  const instance = card(options);
  document.body.append(instance.element);
  return instance;
}

describe("card", () => {
  it("renders a bare surface with no role when it has no name", () => {
    const instance = mount();
    const element = instance.element;
    expect(element.getAttribute("data-slot")).toBe("card");
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.hasAttribute("aria-labelledby")).toBe(false);
    expect(element.querySelector("[data-slot=card-header]")).toBeNull();
    expect(element.querySelector("[data-slot=card-footer]")).toBeNull();
  });

  it("names itself from its title and points at that element", () => {
    const instance = mount({ title: "Billing" });
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("group");
    const title = element.querySelector("[data-slot=card-title]");
    expect(title?.textContent).toBe("Billing");
    expect(element.getAttribute("aria-labelledby")).toBe(title?.id);
    expect(title?.id).not.toBe("");
  });

  it("keeps the heading id when props change, so the label never dangles", () => {
    const instance = mount({ title: "One" });
    const first = instance.element.getAttribute("aria-labelledby");
    instance.update({ title: "Two" });
    expect(instance.element.getAttribute("aria-labelledby")).toBe(first);
    instance.update({ title: "Two", description: "d" });
    expect(instance.element.getAttribute("aria-labelledby")).toBe(first);
  });

  it("renders an action-only header with no heading element", () => {
    const instance = mount({ action: ["Edit"] });
    expect(instance.element.getAttribute("role")).toBe("group");
    expect(instance.element.hasAttribute("aria-labelledby")).toBe(false);
    expect(instance.element.querySelector("[data-slot=card-action]")?.textContent).toBe("Edit");
  });

  it("puts the host's content in the slot and its children after it", () => {
    const instance = mount({
      children: [{ tag: "p", children: ["body"] }],
      footer: [{ tag: "span", children: ["fine print"] }],
    });
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(slot).toBeInstanceOf(HTMLElement);
    expect(instance.slots?.content).toBe(slot);
    expect(slot?.nextElementSibling?.textContent).toBe("body");
    expect(instance.element.querySelector("[data-slot=card-footer]")?.textContent).toBe(
      "fine print",
    );
  });

  it("reports its size and drops a footer when the list empties", () => {
    const instance = mount({ size: "sm", footer: ["x"] });
    expect(instance.element.getAttribute("data-size")).toBe("sm");
    instance.update({ size: "sm", footer: [] });
    settle();
    expect(instance.element.querySelector("[data-slot=card-footer]")).toBeNull();
  });
});

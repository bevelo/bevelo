import { afterEach, describe, expect, it } from "vite-plus/test";
import { item } from "../src/components/item";
import { flush } from "../src/signal";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof item>[0] = {}) {
  const instance = item(options);
  document.body.append(instance.element);
  return instance;
}

describe("item", () => {
  it("is a plain row with no role of its own", () => {
    const element = mount({ title: "Ada" }).element;
    expect(element.getAttribute("data-slot")).toBe("item");
    expect(element.hasAttribute("role")).toBe(false);
    expect(element.hasAttribute("aria-selected")).toBe(false);
    expect(element.hasAttribute("aria-disabled")).toBe(false);
  });

  it("renders only the regions it was given", () => {
    const bare = mount({ title: "Ada" }).element;
    expect(bare.querySelector("[data-slot=item-leading]")).toBeNull();
    expect(bare.querySelector("[data-slot=item-trailing]")).toBeNull();
    expect(bare.querySelector("[data-slot=item-title]")?.textContent).toBe("Ada");
  });

  it("puts the host's content in the slot inside the content region", () => {
    const instance = mount({ children: [{ tag: "em", children: ["extra"] }] });
    const slot = instance.element.querySelector("[data-slot=content]");
    expect(instance.slots?.content).toBe(slot);
    expect(slot?.parentElement?.getAttribute("data-slot")).toBe("item-content");
    expect(slot?.nextElementSibling?.textContent).toBe("extra");
  });

  it("renders a meta hint and trailing controls in one region", () => {
    const element = mount({ title: "x", meta: "2m", trailing: [{ tag: "button", children: ["…"] }] })
      .element;
    const trailing = element.querySelector("[data-slot=item-trailing]");
    expect(trailing?.querySelector("[data-slot=item-meta]")?.textContent).toBe("2m");
    expect(trailing?.querySelector("button")).not.toBeNull();
  });

  it("reports selection and disability as styling facts", () => {
    const instance = mount({ selected: true, disabled: true });
    expect(instance.element.hasAttribute("data-selected")).toBe(true);
    expect(instance.element.hasAttribute("data-disabled")).toBe(true);
    instance.update({ selected: false, disabled: false });
    flush();
    expect(instance.element.hasAttribute("data-selected")).toBe(false);
    expect(instance.element.hasAttribute("data-disabled")).toBe(false);
  });

  it("carries the size and variant the stylesheet selects", () => {
    const element = mount({ size: "sm", variant: "muted" }).element;
    expect(element.getAttribute("data-size")).toBe("sm");
    expect(element.getAttribute("data-variant")).toBe("muted");
  });
});

import { afterEach, describe, expect, it } from "vite-plus/test";
import { separator } from "../src/components/separator";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof separator>[0] = {}) {
  const instance = separator(options);
  document.body.append(instance.element);
  return instance;
}

const ariaAttributes = (element: Element): string[] =>
  element
    .getAttributeNames()
    .filter((name) => name === "role" || name.startsWith("aria-"));

describe("separator", () => {
  it("renders a horizontal separator by default", () => {
    const instance = mount();
    const element = instance.element;
    expect(element.tagName).toBe("DIV");
    expect(element.getAttribute("role")).toBe("separator");
    expect(element.getAttribute("aria-orientation")).toBe("horizontal");
    expect(element.hasAttribute("aria-label")).toBe(false);
    expect(element.getAttribute("data-orientation")).toBe("horizontal");
    expect(element.hasAttribute("data-decorative")).toBe(false);
  });

  it("reports a vertical orientation", () => {
    const instance = mount({ orientation: "vertical" });
    expect(instance.element.getAttribute("aria-orientation")).toBe("vertical");
    expect(instance.element.getAttribute("data-orientation")).toBe("vertical");
  });

  it("carries a label as its accessible name", () => {
    const instance = mount({ label: "Account settings" });
    expect(instance.element.getAttribute("role")).toBe("separator");
    expect(instance.element.getAttribute("aria-label")).toBe("Account settings");
    expect(instance.element.getAttribute("data-label")).toBe("Account settings");
  });

  it("is removed from the accessibility tree when decorative", () => {
    const instance = mount({ decorative: true });
    const element = instance.element;
    expect(element.getAttribute("role")).toBe("none");
    expect(element.hasAttribute("aria-orientation")).toBe(false);
    expect(ariaAttributes(element)).toEqual(["role"]);
    expect(element.hasAttribute("data-decorative")).toBe(true);
  });

  it("ignores a label when decorative", () => {
    const instance = mount({ decorative: true, label: "ignore me" });
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
    expect(instance.element.hasAttribute("data-label")).toBe(false);
  });

  it("keeps its label out of the text content", () => {
    // The label is the element's name, not a caption inside it: a separator
    // with visible text is a different pattern.
    const instance = mount({ label: "Account settings" });
    expect(instance.element.textContent).toBe("");
  });

  it("is never in the tab order", () => {
    const semantic = mount({ label: "Between" });
    const decorative = mount({ decorative: true });
    expect(semantic.element.hasAttribute("tabindex")).toBe(false);
    expect(decorative.element.hasAttribute("tabindex")).toBe(false);
  });

  it("updates its orientation and decorative flag", () => {
    const instance = mount({ orientation: "horizontal" });
    instance.update({ orientation: "vertical" });
    settle();
    expect(instance.element.getAttribute("aria-orientation")).toBe("vertical");

    instance.update({ decorative: true });
    settle();
    expect(instance.element.getAttribute("role")).toBe("none");
    expect(instance.element.hasAttribute("aria-orientation")).toBe(false);
  });

  it("removes the name again when the label empties", () => {
    const instance = mount({ label: "Account settings" });
    instance.update({ label: "" });
    settle();
    expect(instance.element.hasAttribute("aria-label")).toBe(false);
    expect(instance.element.getAttribute("role")).toBe("separator");
  });

  it("keeps a semantic separator exposed with no label", () => {
    const instance = mount();
    expect(instance.element.getAttribute("role")).toBe("separator");
    expect(ariaAttributes(instance.element)).toEqual(["role", "aria-orientation"]);
  });
});

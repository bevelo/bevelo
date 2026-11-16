import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { nativeSelect } from "../src/components/native-select";
import type { NativeSelectOption } from "../src/components/native-select";
import { flush } from "../src/signal";

afterEach(() => {
  document.body.innerHTML = "";
});

const countries: NativeSelectOption[] = [
  { value: "nl", label: "Netherlands" },
  { value: "de", label: "Germany", disabled: true },
];

function mount(options: Parameters<typeof nativeSelect>[0] = {}) {
  const instance = nativeSelect(options);
  document.body.append(instance.element);
  return instance;
}

const control = (element: Element): HTMLSelectElement =>
  element.querySelector("select") as HTMLSelectElement;

describe("native-select", () => {
  it("renders a real select with options, and no prompt unless asked", () => {
    const instance = mount({ options: countries });
    const select = control(instance.element);
    expect(select.tagName).toBe("SELECT");
    expect(select.querySelectorAll("option")).toHaveLength(2);
    expect(select.querySelector("option")?.textContent).toBe("Netherlands");
    expect(select.querySelector("option")?.getAttribute("data-slot")).toBe(
      "native-select-option",
    );
  });

  it("offers a prompt option only when no option already holds the empty value", () => {
    const prompted = mount({ options: countries, placeholder: "Pick a country" });
    const prompt = control(prompted.element).querySelector("option[value='']");
    expect(prompt?.textContent).toBe("Pick a country");
    expect(prompt?.hasAttribute("disabled")).toBe(true);

    const occupied = mount({
      options: [{ value: "", label: "None" }, ...countries],
      placeholder: "Pick a country",
    });
    expect(control(occupied.element).querySelectorAll("option[value='']")).toHaveLength(1);
  });

  it("reports a change and keeps its own value when uncontrolled", () => {
    const onChange = vi.fn();
    const instance = mount({ options: countries, onChange });
    const select = control(instance.element);
    select.value = "de";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onChange).toHaveBeenCalledWith("de");
    expect(instance.api.value()).toBe("de");
  });

  it("renders the host's value and refuses to drift from it", () => {
    const instance = mount({ options: countries, value: "nl" });
    const select = control(instance.element);
    expect(select.value).toBe("nl");
    select.value = "de";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    // Controlled: the host did not accept it, and the DOM is written back.
    expect(select.value).toBe("nl");
    expect(instance.api.value()).toBe("nl");
    instance.update({ options: countries, value: "de" });
    flush();
    expect(select.value).toBe("de");
  });

  it("wires its caption to the control and keeps the id stable", () => {
    const instance = mount({ options: countries, label: "Country", required: true, id: "country" });
    const label = instance.element.querySelector("label");
    expect(label?.getAttribute("for")).toBe("country");
    expect(control(instance.element).id).toBe("country");
    expect(control(instance.element).hasAttribute("required")).toBe(true);
    expect(instance.element.querySelector("[data-required-marker]")).not.toBeNull();
  });

  it("gives two instances distinct ids when the host pins none", () => {
    const first = mount({ options: countries, label: "A" });
    const second = mount({ options: countries, label: "B" });
    expect(control(first.element).id).not.toBe(control(second.element).id);
  });

  it("mirrors disabled, invalid and the description onto the control", () => {
    const instance = mount({
      options: countries,
      disabled: true,
      invalid: true,
      describedBy: "hint",
      name: "country",
    });
    const select = control(instance.element);
    expect(select.hasAttribute("disabled")).toBe(true);
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(select.getAttribute("aria-describedby")).toBe("hint");
    expect(select.getAttribute("name")).toBe("country");
    expect(instance.element.hasAttribute("data-disabled")).toBe(true);
    expect(instance.element.hasAttribute("data-invalid")).toBe(true);
  });

  it("hides the chevron it paints from the accessibility tree", () => {
    const icon = mount({ options: countries }).element.querySelector(
      "[data-slot=native-select-icon]",
    );
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });
});

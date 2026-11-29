// The native select on Solid's headless path: the primitive owns the value, the
// id and the change listener; Solid owns the frame, the caption and the options.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { NativeSelect } from "../src/native-select";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

const countries = [
  { value: "gb", label: "United Kingdom" },
  { value: "fr", label: "France" },
];

const selectOf = (root: HTMLElement): HTMLSelectElement => {
  const found = root.querySelector<HTMLSelectElement>("select");
  if (found === null) {
    throw new Error("no select");
  }
  return found;
};

const choose = (select: HTMLSelectElement, value: string): void => {
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
};

describe("Solid NativeSelect", () => {
  it("renders the frame, the caption wired to the control, and the chevron", () => {
    const view = renderView(() => (
      <NativeSelect label="Country" options={countries} required />
    ));
    const frame = view.firstElementChild as HTMLElement;
    expect(frame.getAttribute("data-slot")).toBe("native-select-wrapper");
    expect(frame.getAttribute("data-size")).toBe("default");

    const label = view.querySelector("label");
    expect(label?.getAttribute("data-slot")).toBe("native-select-label");
    expect(label?.textContent).toBe("Country*");
    const select = selectOf(view);
    expect(select.getAttribute("data-slot")).toBe("native-select");
    expect(select.id).not.toBe("");
    expect(label?.getAttribute("for")).toBe(select.id);
    expect(view.querySelector('[data-part="icon"]')?.getAttribute("aria-hidden")).toBe("true");
    expect(view.querySelectorAll("option")).toHaveLength(2);
  });

  it("renders the prompt only when asked and no option holds the empty value", () => {
    const view = renderView(() => (
      <NativeSelect placeholder="Choose one" options={countries} />
    ));
    const options = view.querySelectorAll("option");
    expect(options).toHaveLength(3);
    expect(options[0]?.textContent).toBe("Choose one");
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    const colliding = renderView(() => (
      <NativeSelect placeholder="Choose one" options={[{ value: "", label: "Any" }]} />
    ));
    expect(colliding.querySelectorAll("option")).toHaveLength(1);
    expect(colliding.querySelector("option")?.textContent).toBe("Any");
  });

  it("keeps its own value and reports the choice through either alias", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const view = renderView(() => (
      <NativeSelect
        options={countries}
        defaultValue="gb"
        onChange={onChange}
        onValueChange={onValueChange}
      />
    ));
    const select = selectOf(view);
    expect(select.value).toBe("gb");
    choose(select, "fr");
    // The canonical name wins when the host passes both: one gesture, one call.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("fr");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(selectOf(view).value).toBe("fr");

    const aliasOnly = vi.fn();
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";
    const aliased = renderView(() => (
      <NativeSelect options={countries} onValueChange={aliasOnly} />
    ));
    choose(selectOf(aliased), "gb");
    expect(aliasOnly).toHaveBeenCalledWith("gb");
  });

  it("keeps a controlled value the host did not accept", () => {
    const onChange = vi.fn();
    const [value, setValue] = createSignal("gb");
    const view = renderView(() => (
      <NativeSelect value={value()} options={countries} onChange={onChange} />
    ));
    choose(selectOf(view), "fr");
    expect(onChange).toHaveBeenCalledWith("fr");
    expect(selectOf(view).value).toBe("gb");
    setValue("fr");
    expect(selectOf(view).value).toBe("fr");
  });

  it("follows new options and keeps the host's channels on the frame", () => {
    const [options, setOptions] = createSignal(countries);
    const view = renderView(() => (
      <NativeSelect options={options()} class="field-control" data-testid="country" />
    ));
    const frame = view.firstElementChild as HTMLElement;
    expect(frame.className).toBe("field-control");
    expect(frame.getAttribute("data-testid")).toBe("country");
    expect(view.querySelectorAll("option")).toHaveLength(2);
    setOptions([...countries, { value: "de", label: "Germany" }]);
    expect(view.querySelectorAll("option")).toHaveLength(3);
  });

  it("mirrors disabled, invalid, name and the description onto the control", () => {
    const view = renderView(() => (
      <NativeSelect
        options={countries}
        disabled
        required
        invalid
        name="country"
        describedBy="country-hint"
        size="sm"
      />
    ));
    const select = selectOf(view);
    expect(select.disabled).toBe(true);
    expect(select.required).toBe(true);
    expect(select.name).toBe("country");
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(select.getAttribute("aria-describedby")).toBe("country-hint");
    expect(select.getAttribute("data-size")).toBe("sm");
    expect(view.firstElementChild?.getAttribute("data-disabled")).toBe("");
  });
});

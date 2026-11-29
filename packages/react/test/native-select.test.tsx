// The native select on the headless path: the primitive owns the value, the id
// and the change listener; React owns the frame, the caption and the options.
// These pin the markup the view-based component produced, the controlled
// contract, the prompt rule and the host channels.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { NativeSelect } from "../src/native-select";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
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
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

describe("NativeSelect", () => {
  it("renders the frame, the caption, the control and the chevron", () => {
    const view = render(<NativeSelect label="Country" options={countries} required />);
    const frame = view.container.firstElementChild;
    expect(frame?.tagName).toBe("DIV");
    expect(frame?.getAttribute("data-slot")).toBe("native-select-wrapper");
    expect(frame?.getAttribute("data-size")).toBe("default");

    const label = view.container.querySelector("label");
    expect(label?.getAttribute("data-slot")).toBe("native-select-label");
    expect(label?.getAttribute("data-part")).toBe("label");
    expect(label?.getAttribute("data-required")).toBe("");
    expect(label?.textContent).toBe("Country*");
    expect(label?.querySelector("[data-required-marker]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    const select = selectOf(view.container);
    expect(select.getAttribute("data-slot")).toBe("native-select");
    expect(select.getAttribute("data-size")).toBe("default");
    // The caption names the control through the id the primitive generated.
    expect(select.id).not.toBe("");
    expect(label?.getAttribute("for")).toBe(select.id);
    expect(select.querySelectorAll("option")).toHaveLength(2);
    expect(select.querySelector("option")?.getAttribute("data-slot")).toBe(
      "native-select-option",
    );

    const icon = view.container.querySelector('[data-part="icon"]');
    expect(icon?.tagName).toBe("SPAN");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.textContent).toBe("\u25be");
    view.unmount();
  });

  it("renders the prompt only when asked and no option answers the empty value", () => {
    const withPrompt = render(
      <NativeSelect label="Country" placeholder="Choose one" options={countries} />,
    );
    const options = withPrompt.container.querySelectorAll("option");
    expect(options).toHaveLength(3);
    expect(options[0]?.textContent).toBe("Choose one");
    expect(options[0]?.getAttribute("value")).toBe("");
    expect(options[0]?.disabled).toBe(true);
    withPrompt.unmount();

    const colliding = render(
      <NativeSelect
        placeholder="Choose one"
        options={[{ value: "", label: "Anywhere" }, ...countries]}
      />,
    );
    expect(colliding.container.querySelectorAll("option")).toHaveLength(3);
    expect(colliding.container.querySelector("option")?.textContent).toBe("Anywhere");
    colliding.unmount();
  });

  it("keeps its own value and reports the chosen one through either alias", () => {
    const onChange = vi.fn();
    const onValueChange = vi.fn();
    const view = render(
      <NativeSelect
        label="Country"
        options={countries}
        defaultValue="gb"
        onChange={onChange}
        onValueChange={onValueChange}
      />,
    );
    const select = selectOf(view.container);
    expect(select.value).toBe("gb");
    choose(select, "fr");
    // The host passed both names; the kernel folds them into one group whose
    // canonical name wins, so one gesture is one call and never two.
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("fr");
    expect(onValueChange).not.toHaveBeenCalled();
    expect(selectOf(view.container).value).toBe("fr");
    view.unmount();
  });

  it("accepts the older onValueChange spelling on its own", () => {
    const onValueChange = vi.fn();
    const view = render(
      <NativeSelect options={countries} onValueChange={onValueChange} />,
    );
    choose(selectOf(view.container), "fr");
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith("fr");
    view.unmount();
  });

  it("reports a controlled change without owning the value", () => {
    const onChange = vi.fn();
    const view = render(
      <NativeSelect value="gb" options={countries} onChange={onChange} />,
    );
    choose(selectOf(view.container), "fr");
    expect(onChange).toHaveBeenCalledWith("fr");
    expect(selectOf(view.container).value).toBe("gb");

    view.rerender(<NativeSelect value="fr" options={countries} onChange={onChange} />);
    expect(selectOf(view.container).value).toBe("fr");
    view.unmount();
  });

  it("gives two instances distinct ids and lets the host pin one", () => {
    const view = render(
      <>
        <NativeSelect label="One" options={countries} />
        <NativeSelect label="Two" options={countries} />
      </>,
    );
    const selects = view.container.querySelectorAll("select");
    expect(selects[0]?.id).not.toBe("");
    expect(selects[0]?.id).not.toBe(selects[1]?.id);
    view.unmount();

    const pinned = render(<NativeSelect id="country" label="Country" options={countries} />);
    expect(selectOf(pinned.container).id).toBe("country");
    expect(pinned.container.querySelector("label")?.getAttribute("for")).toBe("country");
    pinned.unmount();
  });

  it("mirrors disabled, required, invalid, name and the description onto the control", () => {
    const view = render(
      <NativeSelect
        label="Country"
        options={countries}
        disabled
        required
        invalid
        name="country"
        describedBy="country-hint"
        size="sm"
      />,
    );
    const select = selectOf(view.container);
    expect(select.disabled).toBe(true);
    expect(select.required).toBe(true);
    expect(select.name).toBe("country");
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(select.getAttribute("aria-describedby")).toBe("country-hint");
    expect(select.getAttribute("data-size")).toBe("sm");
    expect(select.getAttribute("data-disabled")).toBe("");
    expect(select.getAttribute("data-invalid")).toBe("");
    expect(view.container.firstElementChild?.getAttribute("data-disabled")).toBe("");
    view.unmount();
  });

  it("puts the host's channels on the frame", () => {
    const view = render(
      <NativeSelect
        label="Country"
        options={countries}
        className="field-control"
        style={{ minWidth: 120 }}
        data-testid="country"
      />,
    );
    const frame = view.container.firstElementChild as HTMLElement;
    expect(frame.className).toBe("field-control");
    expect(frame.style.minWidth).toBe("120px");
    expect(frame.getAttribute("data-testid")).toBe("country");
    view.unmount();
  });
});

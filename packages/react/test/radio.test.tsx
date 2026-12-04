// The radio group on the headless path: the primitive's ARIA and roving tab stop
// on React-rendered elements, with the wrapper owning focus and the live form
// carriers.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Radio, RadioGroup, RadioIndicator, createRadioGroupController } from "../src/radio";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ITEMS = [
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
];

let container: HTMLDivElement | undefined;

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: React.ReactNode) {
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

const radios = (host: HTMLElement): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>('[role="radio"]'),
];

const checked = (host: HTMLElement): string[] =>
  radios(host)
    .filter((radio) => radio.getAttribute("aria-checked") === "true")
    .map((radio) => radio.getAttribute("data-value") ?? "");

describe("Radio", () => {
  it("renders a labelled radiogroup with one row per item", () => {
    const view = render(<Radio label="Size" items={ITEMS} defaultValue="md" />);
    const group = view.container.querySelector<HTMLElement>('[role="radiogroup"]');
    expect(group).not.toBeNull();
    expect(group?.getAttribute("aria-label")).toBe("Size");
    expect(group?.getAttribute("data-slot")).toBe("radio-group");
    expect(group?.getAttribute("data-part")).toBe("group");
    expect(radios(view.container).map((radio) => radio.getAttribute("data-value"))).toEqual([
      "sm",
      "md",
      "lg",
    ]);
    expect(checked(view.container)).toEqual(["md"]);
    const rows = view.container.querySelectorAll('label[data-slot="label"]');
    expect(rows.length).toBe(3);
    expect(rows[0]?.textContent).toBe("Small");
    // One tab stop, on the selected radio.
    expect(radios(view.container).map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
    view.unmount();
  });

  it("selects on a press and reports the value", () => {
    const onChange = vi.fn();
    const view = render(<Radio label="Size" items={ITEMS} onChange={onChange} />);
    const target = radios(view.container)[2];
    act(() => {
      target?.click();
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("lg", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view.container)).toEqual(["lg"]);
    view.unmount();
  });

  it("reports a controlled press without moving the selection", () => {
    const onChange = vi.fn();
    const view = render(
      <Radio label="Size" items={ITEMS} value="sm" onChange={onChange} />,
    );
    const target = radios(view.container)[2];
    act(() => {
      target?.click();
    });
    expect(onChange).toHaveBeenLastCalledWith("lg", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view.container)).toEqual(["sm"]);
    view.rerender(<Radio label="Size" items={ITEMS} value="lg" onChange={onChange} />);
    expect(checked(view.container)).toEqual(["lg"]);
    view.unmount();
  });

  it("moves, selects and focuses on the arrows", () => {
    const onChange = vi.fn();
    const view = render(
      <Radio label="Size" items={ITEMS} defaultValue="sm" onChange={onChange} />,
    );
    const group = view.container.querySelector<HTMLElement>('[role="radiogroup"]')!;
    act(() => {
      group.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith("md", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view.container)).toEqual(["md"]);
    const active = document.activeElement;
    expect(active?.getAttribute("role")).toBe("radio");
    expect(active?.getAttribute("data-value")).toBe("md");
    expect(radios(view.container).map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
    view.unmount();
  });

  it("keeps focus movement but not the value while readOnly", () => {
    const onChange = vi.fn();
    const view = render(
      <Radio label="Size" items={ITEMS} defaultValue="sm" readOnly onChange={onChange} />,
    );
    const group = view.container.querySelector<HTMLElement>('[role="radiogroup"]')!;
    act(() => {
      group.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
    });
    expect(checked(view.container)).toEqual(["sm"]);
    expect(document.activeElement?.getAttribute("data-value")).toBe("md");
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("disables the group and every radio", () => {
    const onChange = vi.fn();
    const view = render(<Radio label="Size" items={ITEMS} disabled onChange={onChange} />);
    const group = view.container.querySelector<HTMLElement>('[role="radiogroup"]');
    expect(group?.getAttribute("aria-disabled")).toBe("true");
    expect(radios(view.container).every((radio) => radio.tabIndex === -1)).toBe(true);
    act(() => {
      radios(view.container)[0]?.click();
    });
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("renders the host's indicator inside every control", () => {
    const view = render(
      <Radio
        label="Size"
        items={ITEMS}
        indicator={[{ tag: "i", attrs: { "data-glyph": "" }, children: ["x"] }]}
      />,
    );
    const marks = view.container.querySelectorAll('[data-part="indicator"]');
    expect(marks.length).toBe(3);
    expect(marks[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(marks[0]?.querySelector("[data-glyph]")).not.toBeNull();
    view.unmount();
  });

  it("renders the item description and icon slots", () => {
    const view = render(
      <Radio
        label="Size"
        items={[
          {
            value: "sm",
            label: "Small",
            description: "Compact",
            icon: [{ tag: "i", attrs: { "data-icon-glyph": "" } }],
          },
        ]}
      />,
    );
    expect(view.container.querySelector("[data-description]")?.textContent).toBe("Compact");
    expect(view.container.querySelector("[data-icon] [data-icon-glyph]")).not.toBeNull();
    view.unmount();
  });

  it("keeps the hidden form carriers in step with the selection", () => {
    const view = render(<Radio label="Size" items={ITEMS} name="size" defaultValue="sm" />);
    const inputs = [...view.container.querySelectorAll<HTMLInputElement>("input")];
    expect(inputs.length).toBe(3);
    expect(inputs.map((input) => input.type)).toEqual(["radio", "radio", "radio"]);
    expect(inputs.map((input) => input.value)).toEqual(["sm", "md", "lg"]);
    expect(inputs.map((input) => input.checked)).toEqual([true, false, false]);
    act(() => {
      radios(view.container)[1]?.click();
    });
    expect(inputs.map((input) => input.checked)).toEqual([false, true, false]);
    view.unmount();
  });

  it("renders no carrier when the field is unnamed", () => {
    const view = render(<Radio label="Size" items={ITEMS} />);
    expect(view.container.querySelectorAll("input").length).toBe(0);
    view.unmount();
  });

  it("supports compound Radio items inside wrapper components and parent labels", () => {
    const onChange = vi.fn();
    function StackCard({ value, label }: { value: string; label: string }) {
      return (
        <label data-testid={`card-${value}`}>
          <span>{label}</span>
          <Radio value={value} className="dot">
            <RadioIndicator>
              <i data-testid={`check-${value}`} />
            </RadioIndicator>
          </Radio>
        </label>
      );
    }
    const view = render(
      <RadioGroup defaultValue="react" onChange={onChange}>
        <StackCard value="react" label="React" />
        <StackCard value="vue" label="Vue" />
      </RadioGroup>,
    );
    expect(view.container.querySelectorAll('[data-slot="radio"]').length).toBe(2);
    expect(view.container.querySelector('[data-testid="check-react"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="check-vue"]')).toBeNull();

    const vueLabel = view.container.querySelector<HTMLLabelElement>('[data-testid="card-vue"]')!;
    act(() => {
      vueLabel.click();
    });
    expect(onChange).toHaveBeenCalledWith("vue", expect.objectContaining({ reason: expect.any(String) }));
    expect(view.container.querySelector('[data-testid="check-vue"]')).not.toBeNull();
    // The unchecked mark plays its exit before it unmounts.
    expect(view.container.querySelector('[data-testid="check-react"]')?.parentElement?.hasAttribute("data-ending-style")).toBe(true);
    expect(radios(view.container)[1]?.hasAttribute("data-checked")).toBe(true);
    view.unmount();
  });

  it("clears the choice when the controller sets the value to null", () => {
    const controller = createRadioGroupController();
    const onChange = vi.fn();
    const view = render(
      <Radio label="Size" items={ITEMS} defaultValue="md" controller={controller} onChange={onChange} />,
    );
    expect(checked(view.container)).toEqual(["md"]);
    act(() => controller.setValue("lg"));
    expect(checked(view.container)).toEqual(["lg"]);
    act(() => controller.setValue(null));
    expect(checked(view.container)).toEqual([]);
    expect(controller.value()).toBe("");
    expect(onChange).toHaveBeenLastCalledWith("", expect.objectContaining({ reason: expect.any(String) }));
    view.unmount();
  });

  it("asks a controlled host to clear when the controller sets null", () => {
    const controller = createRadioGroupController();
    const onChange = vi.fn();
    const view = render(
      <Radio label="Size" items={ITEMS} value="md" controller={controller} onChange={onChange} />,
    );
    act(() => controller.setValue(null));
    expect(onChange).toHaveBeenCalledWith("", expect.objectContaining({ reason: expect.any(String) }));
    expect(checked(view.container)).toEqual(["md"]);
    view.unmount();
  });
});

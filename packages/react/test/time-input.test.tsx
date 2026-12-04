// The time input's single-field shape, on the headless primitive. The segmented
// shape is covered in a real browser by the date-input conformance specs.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TimeInput } from "../src/time-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("TimeInput", () => {
  it("renders one field in the single-field shape and parses an AM/PM suffix", () => {
    const onChange = vi.fn();
    const view = render(
      <TimeInput label="Bedtime" singleField defaultValue={{ hour: 9, minute: 30 }} onChange={onChange} />,
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.getAttribute("role")).toBeNull();
    expect(root.getAttribute("data-single")).toBe("");
    expect(view.container.querySelectorAll("[role=spinbutton]")).toHaveLength(0);
    const field = view.container.querySelector<HTMLInputElement>("input")!;
    expect(field.value).toBe("9:30");
    expect(field.getAttribute("aria-label")).toBe("Bedtime");
    act(() => {
      field.value = "9:30 pm";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      field.focus();
      field.blur();
    });
    expect(onChange).toHaveBeenLastCalledWith(
      { hour: 21, minute: 30 },
      expect.objectContaining({ reason: "input-change" }),
    );
    view.unmount();
  });
});

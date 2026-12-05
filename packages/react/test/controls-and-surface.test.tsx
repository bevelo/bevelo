// Behavioral tests for SegmentedControl, ToggleGroup, and DialogSurface in React.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DialogSurface } from "../src/dialog-view";
import { SegmentedControl } from "../src/segmented-control";
import { ToggleGroup } from "../src/toggle-group";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmountRoot: (() => void) | undefined;

function mountReact(node: React.ReactNode): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  unmountRoot = () => {
    act(() => root.unmount());
    container.remove();
  };
  return container;
}

afterEach(() => {
  unmountRoot?.();
  unmountRoot = undefined;
  document.body.innerHTML = "";
});

describe("React SegmentedControl, ToggleGroup, and DialogSurface", () => {
  it("SegmentedControl moves selection via ArrowRight while skipping disabled segments", () => {
    const onChange = vi.fn();
    const container = mountReact(
      createElement(SegmentedControl, {
        label: "View",
        defaultValue: "day",
        items: [
          { value: "day", label: "Day" },
          { value: "week", label: "Week", disabled: true },
          { value: "month", label: "Month" },
        ],
        onChange,
      }),
    );

    const radios = [...container.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios.length).toBe(3);
    expect(radios[0]?.getAttribute("aria-checked")).toBe("true");

    act(() => {
      radios[0]?.focus();
      radios[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(radios[2]?.getAttribute("aria-checked")).toBe("true");
    expect(onChange).toHaveBeenCalledWith(
      "month",
      expect.objectContaining({ reason: "list-navigation" }),
    );
  });

  it("ToggleGroup toggles multiple pressed items independently", () => {
    const onChange = vi.fn();
    const container = mountReact(
      createElement(ToggleGroup, {
        type: "multiple",
        defaultValue: ["bold"],
        items: [
          { value: "bold", label: "Bold" },
          { value: "italic", label: "Italic" },
        ],
        onChange,
      }),
    );

    const buttons = [...container.querySelectorAll<HTMLButtonElement>("button")];
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(buttons[1]?.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      buttons[1]?.click();
    });
    expect(buttons[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(onChange).toHaveBeenLastCalledWith(["bold", "italic"], expect.objectContaining({ reason: expect.any(String) }));
  });

  it("DialogSurface renders alertdialog role, description, and confirms alert actions", () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    mountReact(
      createElement(DialogSurface, {
        alert: true,
        options: {
          open: true,
          modal: true,
          dismissible: false,
          initialFocus: "panel",
          label: "Delete item",
          id: "react-dlg-surface",
          description: "Cannot be undone",
          confirmLabel: "Delete",
          cancelLabel: "Keep",
          onConfirm,
          onOpenChange,
        },
      }),
    );

    const dialog = document.body.querySelector<HTMLElement>('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute("aria-describedby")).toBe("react-dlg-surface-description");
    const confirm = [...document.body.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Delete",
    );
    expect(confirm).not.toBeUndefined();
    act(() => {
      confirm?.click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
  });
});

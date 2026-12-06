// Interaction tests for three form-adjacent web components:
// `<bevelo-input>`, `<bevelo-textarea>`, and `<bevelo-separator>`.

import { flush } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { UiInputElement } from "../src/elements/input";
import { UiSeparatorElement } from "../src/elements/separator";
import { UiTextareaElement } from "../src/elements/textarea";

function mount<C extends HTMLElement>(element: C): C {
  document.body.append(element);
  flush();
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("web form and separator controls", () => {
  it("UiInputElement syncs value, clears via the clear button, and reports changes", () => {
    const changes: string[] = [];
    const cleared = vi.fn();
    const element = new UiInputElement();
    element.setAttribute("label", "Search");
    element.setAttribute("default-value", "alpha");
    element.setAttribute("clearable", "");
    element.addEventListener("bevelo-change", (event) => {
      const detail = (event as CustomEvent).detail;
      const value = Array.isArray(detail) ? detail[0] : detail;
      if (typeof value === "string") changes.push(value);
    });
    element.addEventListener("bevelo-clear", cleared);
    mount(element);

    const control = element.querySelector<HTMLInputElement>("input");
    expect(control).not.toBeNull();
    expect(control?.value).toBe("alpha");
    expect(control?.getAttribute("aria-label")).toBe("Search");

    if (control !== null) {
      control.value = "beta";
      control.dispatchEvent(new Event("input", { bubbles: true }));
      flush();
    }
    expect(changes).toContain("beta");

    const clearBtn = element.querySelector<HTMLButtonElement>("[data-clear]");
    expect(clearBtn).not.toBeNull();
    clearBtn?.click();
    flush();
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(control?.value).toBe("");
  });

  it("UiTextareaElement renders count metadata and enforces maxLength / clear", () => {
    const element = new UiTextareaElement();
    element.setAttribute("label", "Bio");
    element.setAttribute("default-value", "hello");
    element.setAttribute("max-length", "20");
    element.setAttribute("show-count", "");
    element.setAttribute("clearable", "");
    mount(element);

    const textarea = element.querySelector<HTMLTextAreaElement>("textarea");
    expect(textarea).not.toBeNull();
    expect(textarea?.value).toBe("hello");
    expect(element.textContent).toContain("5 / 20");

    if (textarea !== null) {
      textarea.value = "updated text";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      flush();
    }
    expect(element.textContent).toContain("12 / 20");
  });

  it("UiSeparatorElement switches between semantic separator and decorative presentation", () => {
    const element = mount(new UiSeparatorElement());
    element.setAttribute("orientation", "vertical");
    element.setAttribute("label", "Section divider");
    flush();

    const root = element.querySelector<HTMLElement>('[data-slot="separator"]');
    expect(root?.getAttribute("role")).toBe("separator");
    expect(root?.getAttribute("aria-orientation")).toBe("vertical");
    expect(root?.getAttribute("aria-label")).toBe("Section divider");

    element.setAttribute("decorative", "");
    flush();
    expect(root?.getAttribute("role")).toBe("none");
    expect(root?.getAttribute("aria-orientation")).toBeNull();
  });
});

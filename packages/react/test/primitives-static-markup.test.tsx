// The six static-markup wrappers, through their public React surface.
//
// What a host can see: the component's own element (no adapter container), the
// attributes and children the view-based wrapper rendered, the host's own
// channels on that element, the parts appearing and disappearing with state, and
// the same markup on the server as on the client. The primitive kernel itself is
// covered by packages/core/test/primitives-static-markup.test.ts; this file is
// the React half of the pair.

import { act, createElement, type ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Kbd } from "../src/kbd";
import { Label } from "../src/label";
import { Meter } from "../src/meter";
import { Progress } from "../src/progress";
import { Separator } from "../src/separator";
import { Skeleton } from "../src/skeleton";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;


function render(node: ReactNode): {
  container: HTMLDivElement;
  rerender: (next: ReactNode) => void;
  unmount: () => void;
} {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return {
    container: host,
    rerender(next) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      host.remove();
    },
  };
}

function element(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error("expected to find " + selector);
  }
  return found;
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Kbd", () => {
  it("renders a kbd element directly, with the chord inside it", () => {
    const view = render(createElement(Kbd, { keys: ["Ctrl", "K"] }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.tagName.toLowerCase()).toBe("kbd");
    expect(root.getAttribute("data-slot")).toBe("kbd");
    expect(root.getAttribute("data-size")).toBe("md");
    expect(root.getAttribute("data-keys")).toBe("2");
    expect(root.querySelectorAll('[data-slot="kbd-key"]')).toHaveLength(2);
    const separators = root.querySelectorAll('[data-slot="kbd-separator"]');
    expect(separators).toHaveLength(1);
    expect(separators[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(root.textContent).toBe("Ctrl+K");
    view.unmount();
  });

  it("renders one key as the element's own text, with no aria-label", () => {
    const view = render(createElement(Kbd, { label: "Esc" }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.textContent).toBe("Esc");
    expect(root.hasAttribute("aria-label")).toBe(false);
    expect(root.hasAttribute("data-keys")).toBe(false);
    expect(root.querySelector("[data-slot=kbd-key]")).toBeNull();
    view.unmount();
  });

  it("drops blank keys, takes the host separator and names a chord", () => {
    const view = render(
      createElement(Kbd, { keys: ["Ctrl", " ", "K"], separator: " then ", label: "Control K" }),
    );
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("data-keys")).toBe("2");
    expect(root.getAttribute("aria-label")).toBe("Control K");
    expect(root.textContent).toBe("Ctrl then K");
    view.unmount();
  });

  it("writes the host's channels onto the component's own element", () => {
    const view = render(
      createElement("p", null, "Press ", createElement(Kbd, {
        keys: ["K"],
        className: "host-name",
        id: "kbd-1",
        "data-testid": "kb",
        "data-kind": "shortcut",
      } as never), " to search"),
    );
    const paragraph = view.container.children[0] as HTMLElement;
    // A kbd may sit in a paragraph; a container div could not.
    expect(paragraph.querySelector("div")).toBeNull();
    const root = element(paragraph, "kbd");
    expect(root.classList.contains("host-name")).toBe(true);
    expect(root.id).toBe("kbd-1");
    expect(root.getAttribute("data-testid")).toBe("kb");
    expect(root.getAttribute("data-kind")).toBe("shortcut");
    view.unmount();
  });

  it("lets the host put content in the keycap, dropping the chord form", () => {
    const view = render(
      createElement(Kbd, { keys: ["K"] }, createElement("span", { "data-icon": "" }, "K")),
    );
    const root = view.container.children[0] as HTMLElement;
    expect(root.querySelector("[data-slot=kbd-key]")).toBeNull();
    expect(root.querySelector("[data-icon]")).not.toBeNull();
    view.unmount();
  });

  it("follows a prop change without adding a node", () => {
    const view = render(createElement(Kbd, { keys: ["K"] }));
    view.rerender(createElement(Kbd, { keys: ["J"], label: "J key", size: "sm" }));
    const root = view.container.children[0] as HTMLElement;
    expect(view.container.children).toHaveLength(1);
    expect(root.textContent).toBe("J");
    expect(root.getAttribute("aria-label")).toBe("J key");
    expect(root.getAttribute("data-size")).toBe("sm");
    view.unmount();
  });

  it("hands the render prop the component's own attributes and content", () => {
    const view = render(
      createElement(Kbd, {
        keys: ["K"],
        render: (props: Record<string, unknown>) => createElement("samp", props),
      }),
    );
    const root = view.container.children[0] as HTMLElement;
    expect(root.tagName.toLowerCase()).toBe("samp");
    expect(root.getAttribute("data-slot")).toBe("kbd");
    expect(root.textContent).toBe("K");
    view.unmount();
  });
});

describe("Label", () => {
  it("renders a label element wired to its control", () => {
    const view = render(
      createElement(
        "div",
        null,
        createElement("input", { id: "email", type: "checkbox" }),
        createElement(Label, { label: "Email", for: "email" }),
      ),
    );
    const root = element(view.container, "label");
    expect(root.getAttribute("for")).toBe("email");
    expect(root.getAttribute("data-slot")).toBe("label");
    expect(root.textContent).toBe("Email");
    expect((root as HTMLLabelElement).control).toBe(element(view.container, "input"));
    view.unmount();
  });

  it("adds the required marker, hidden from the accessible name", () => {
    const view = render(createElement(Label, { label: "Email", required: true }));
    const root = element(view.container, "label");
    const marker = element(root, "[data-required-marker]");
    expect(marker.getAttribute("aria-hidden")).toBe("true");
    expect(marker.textContent).toBe("*");
    expect(root.getAttribute("data-required")).toBe("");
    expect(root.textContent).toBe("Email*");
    view.unmount();
  });

  it("activates its control when enabled", () => {
    const view = render(
      createElement(
        "div",
        null,
        createElement("input", { id: "agree", type: "checkbox" }),
        createElement(Label, { label: "Agree", for: "agree" }),
      ),
    );
    const input = element(view.container, "input") as HTMLInputElement;
    click(element(view.container, "label"));
    expect(input.checked).toBe(true);
    view.unmount();
  });

  it("stops the click on a disabled label", () => {
    const view = render(
      createElement(
        "div",
        null,
        createElement("input", { id: "agree", type: "checkbox" }),
        createElement(Label, { label: "Agree", for: "agree", disabled: true }),
      ),
    );
    const input = element(view.container, "input") as HTMLInputElement;
    click(element(view.container, "label"));
    expect(input.checked).toBe(false);
    expect(element(view.container, "label").getAttribute("data-disabled")).toBe("");
    view.unmount();
  });

  it("follows a text and association change", () => {
    const view = render(createElement(Label, { label: "One", for: "first" }));
    view.rerender(createElement(Label, { label: "Two", for: "second", required: true }));
    const root = element(view.container, "label");
    expect(root.getAttribute("for")).toBe("second");
    expect(root.textContent).toBe("Two*");
    expect(root.getAttribute("data-required")).toBe("");
    view.unmount();
  });
});

describe("Separator", () => {
  it("renders a semantic horizontal separator by default", () => {
    const view = render(createElement(Separator, {}));
    const root = view.container.children[0] as HTMLElement;
    expect(root.tagName.toLowerCase()).toBe("div");
    expect(root.getAttribute("role")).toBe("separator");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("data-part")).toBe("separator");
    view.unmount();
  });

  it("carries a name and an orientation", () => {
    const view = render(createElement(Separator, { orientation: "vertical", label: "Between" }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
    expect(root.getAttribute("aria-label")).toBe("Between");
    expect(root.textContent).toBe("");
    view.unmount();
  });

  it("is removed from the accessibility tree when decorative", () => {
    const view = render(createElement(Separator, { decorative: true, label: "ignored" }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("role")).toBe("none");
    expect(root.hasAttribute("aria-orientation")).toBe(false);
    expect(root.hasAttribute("aria-label")).toBe(false);
    expect(root.hasAttribute("data-decorative")).toBe(true);
    view.unmount();
  });

  it("follows a prop change and keeps the host's channels", () => {
    const view = render(createElement(Separator, { className: "rule" }));
    expect(view.container.children[0]?.classList.contains("rule")).toBe(true);
    view.rerender(createElement(Separator, { className: "rule", decorative: true }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("role")).toBe("none");
    expect(root.classList.contains("rule")).toBe(true);
    view.unmount();
  });
});

describe("Skeleton", () => {
  it("is invisible to assistive technology and keeps the host's style", () => {
    const view = render(
      createElement(Skeleton, { width: "60%", height: "1.5rem", style: { width: "40%" } }),
    );
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.getAttribute("data-slot")).toBe("skeleton");
    expect(root.getAttribute("data-shape")).toBe("text");
    // The host overrides one declaration; the component's other one survives.
    expect(root.style.width).toBe("40%");
    expect(root.style.height).toBe("1.5rem");
    view.unmount();
  });

  it("renders one span per line only for a multi-line text skeleton", () => {
    const view = render(createElement(Skeleton, { lines: 3 }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("data-lines")).toBe("3");
    expect(root.querySelectorAll("[data-slot=skeleton-line]")).toHaveLength(3);
    view.rerender(createElement(Skeleton, { shape: "circular" }));
    const circular = view.container.children[0] as HTMLElement;
    expect(circular.children).toHaveLength(0);
    expect(circular.hasAttribute("data-lines")).toBe(false);
    view.unmount();
  });

  it("drops a length that is not a CSS length and marks a still skeleton", () => {
    const view = render(createElement(Skeleton, { width: "12px; background: red", animated: false }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.hasAttribute("style")).toBe(false);
    expect(root.hasAttribute("data-animated")).toBe(false);
    view.unmount();
  });
});

describe("Meter", () => {
  it("renders the range, the bar and the computed state", () => {
    const view = render(createElement(Meter, { value: 75 }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("role")).toBe("meter");
    expect(root.getAttribute("aria-valuenow")).toBe("75");
    expect(root.getAttribute("aria-label")).toBe("Meter");
    expect(root.getAttribute("data-percent")).toBe("75");
    expect(root.getAttribute("data-state")).toBe("optimal");
    const track = element(root, '[data-part="track"]');
    const bar = element(root, '[data-part="bar"]');
    expect(track.parentElement).toBe(root);
    expect(bar.parentElement).toBe(track);
    expect(bar.getAttribute("data-percent")).toBe("75");
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    view.unmount();
  });

  it("adds the visible label only when asked", () => {
    const view = render(createElement(Meter, { value: 40, label: "Disk", showLabel: true }));
    const root = view.container.children[0] as HTMLElement;
    const label = element(root, '[data-part="label"]');
    expect(label.textContent).toBe("Disk");
    expect(label.getAttribute("aria-hidden")).toBe("true");
    view.unmount();
  });

  it("recomputes the state when the value changes", () => {
    const view = render(createElement(Meter, { value: 10, low: 20, high: 80 }));
    expect((view.container.children[0] as HTMLElement).getAttribute("data-state")).toBe("critical");
    view.rerender(createElement(Meter, { value: 50, low: 20, high: 80 }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("data-state")).toBe("optimal");
    expect(root.getAttribute("aria-valuenow")).toBe("50");
    expect(element(root, '[data-part="bar"]').getAttribute("data-percent")).toBe("50");
    view.unmount();
  });
});

describe("Progress", () => {
  it("is indeterminate by default, with no number to announce", () => {
    const view = render(createElement(Progress, {}));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("role")).toBe("progressbar");
    expect(root.hasAttribute("aria-valuenow")).toBe(false);
    expect(root.getAttribute("data-indeterminate")).toBe("");
    expect(root.querySelector('[data-part="bar"]')?.hasAttribute("data-percent")).toBe(false);
    view.unmount();
  });

  it("renders a determinate value, including zero", () => {
    const view = render(createElement(Progress, { value: 0 }));
    const root = view.container.children[0] as HTMLElement;
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    expect(root.getAttribute("data-percent")).toBe("0");
    expect(root.hasAttribute("data-indeterminate")).toBe(false);
    view.unmount();
  });

  it("renders the label and the value readout only when asked", () => {
    const view = render(
      createElement(Progress, {
        value: 40,
        label: "Upload",
        valueText: "four tenths",
        showLabel: true,
        showValue: true,
      }),
    );
    const root = view.container.children[0] as HTMLElement;
    expect(element(root, '[data-part="label"]').textContent).toBe("Upload");
    expect(element(root, '[data-part="value"]').textContent).toBe("four tenths");
    expect(element(root, '[data-part="value"]').getAttribute("aria-hidden")).toBe("true");
    view.unmount();
  });

  it("hides the value readout again for an indeterminate bar", () => {
    const view = render(createElement(Progress, { value: 40, showValue: true }));
    expect(view.container.querySelector('[data-part="value"]')).not.toBeNull();
    view.rerender(createElement(Progress, { showValue: true }));
    expect(view.container.querySelector('[data-part="value"]')).toBeNull();
    expect(
      (view.container.children[0] as HTMLElement).getAttribute("data-indeterminate"),
    ).toBe("");
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// SSR and hydration
// ---------------------------------------------------------------------------

describe("server rendering", () => {
  it("server-renders a kbd chord with real markup", () => {
    const html = renderToString(
      createElement(Kbd, { keys: ["Ctrl", "K"], label: "Control K" }),
    );
    expect(html).toContain("<kbd");
    expect(html).toContain('data-slot="kbd"');
    expect(html).toContain('data-keys="2"');
    expect(html).toContain('aria-label="Control K"');
    expect(html).toContain('data-slot="kbd-key"');
    expect(html).toContain('data-slot="kbd-separator"');
    expect(html).toContain('aria-hidden="true"');
  });

  it("server-renders a meter and a progress bar with their ARIA", () => {
    const meter = renderToString(createElement(Meter, { value: 75, low: 20, high: 80 }));
    expect(meter).toContain('role="meter"');
    expect(meter).toContain('aria-valuenow="75"');
    expect(meter).toContain('data-percent="75"');

    const progress = renderToString(createElement(Progress, { value: 40, showValue: true }));
    expect(progress).toContain('role="progressbar"');
    expect(progress).toContain('aria-valuenow="40"');
    expect(progress).toContain('data-part="value"');
    expect(progress).toContain("40%");
  });

  it("server-renders a required label with its marker", () => {
    const html = renderToString(createElement(Label, { label: "Email", for: "email", required: true }));
    expect(html).toContain('for="email"');
    expect(html).toContain('data-required-marker=""');
    expect(html).toContain(">Email<");
    expect(html).toContain(">*</span>");
  });

  it("hydrates the server markup without a mismatch", async () => {
    const tree = createElement(Kbd, { keys: ["Ctrl", "K"], label: "Control K" });
    const html = renderToString(tree);
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);

    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map((arg) => String(arg)).join(" "));
    });
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        root = hydrateRoot(host, tree);
      });
    } finally {
      spy.mockRestore();
    }
    expect(errors).toEqual([]);
    expect(host.querySelectorAll('[data-slot="kbd-key"]')).toHaveLength(2);
    await act(async () => root?.unmount());
    host.remove();
  });
});

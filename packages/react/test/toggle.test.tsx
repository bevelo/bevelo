// The React toggle, on the headless primitive: the button, the alias, the
// controlled value, the disabled guard and the icon channel.

import { act, createElement } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Toggle } from "../src/toggle";
import { ToggleRootPart } from "../src/toggle-parts";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

function rerender(node: ReactElement): void {
  act(() => {
    root?.render(node);
  });
}

const button = (host: ParentNode): HTMLButtonElement => {
  const element = host.querySelector<HTMLButtonElement>("[data-slot=toggle]");
  if (element === null) {
    throw new Error("expected the toggle's button");
  }
  return element;
};

describe("Toggle", () => {
  it("renders one native button with aria-pressed", () => {
    const host = render(<Toggle label="Bold" />);
    const element = button(host);
    expect(element.tagName).toBe("BUTTON");
    expect(element.getAttribute("type")).toBe("button");
    expect(element.getAttribute("aria-pressed")).toBe("false");
    expect(element.getAttribute("data-state")).toBe("off");
    expect(element.textContent).toBe("Bold");
    expect(host.children.length).toBe(1);
  });

  it("toggles on click and reports the next value", () => {
    const onChange = vi.fn();
    const host = render(<Toggle label="Bold" onChange={onChange} />);
    act(() => {
      button(host).click();
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(button(host).getAttribute("aria-pressed")).toBe("true");
    expect(button(host).getAttribute("data-state")).toBe("on");
  });

  it("renders the host's controlled value and reports without applying", () => {
    const onChange = vi.fn();
    const host = render(<Toggle label="Bold" pressed={false} onChange={onChange} />);
    act(() => {
      button(host).click();
    });
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(button(host).getAttribute("aria-pressed")).toBe("false");
  });

  it("follows the controlled value through a rerender", () => {
    const host = render(<Toggle label="Bold" pressed={false} />);
    rerender(<Toggle label="Bold" pressed={true} />);
    expect(button(host).getAttribute("aria-pressed")).toBe("true");
    rerender(<Toggle label="Bold" pressed={false} />);
    expect(button(host).getAttribute("aria-pressed")).toBe("false");
  });

  it("refuses every activation path while disabled", () => {
    const onChange = vi.fn();
    const host = render(<Toggle label="Bold" disabled onChange={onChange} />);
    const element = button(host);
    expect(element.hasAttribute("disabled")).toBe(true);
    expect(element.getAttribute("aria-disabled")).toBe("true");
    expect(element.getAttribute("data-disabled")).toBe("");
    act(() => {
      element.click();
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(element.getAttribute("aria-pressed")).toBe("false");
  });

  it("mounts a React icon inside the icon part, hidden from the name", () => {
    const host = render(<Toggle label="Bold" icon={<span data-glyph="">B</span>} />);
    const icon = host.querySelector<HTMLElement>('[data-slot="toggle-icon"]');
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("[data-glyph]")?.textContent).toBe("B");
    expect(button(host).textContent).toBe("BBold");
  });

  it("mounts a description icon, the channel the prop had before", () => {
    const host = render(
      <Toggle label="Bold" icon={[{ tag: "span", attrs: { "data-glyph": "B" }, children: ["B"] }]} />,
    );
    expect(host.querySelector("[data-glyph]")?.textContent).toBe("B");
    expect(button(host).textContent).toBe("BBold");
  });

  it("lets an icon-only toggle carry the name", () => {
    const host = render(<Toggle icon={<span>★</span>} />);
    expect(host.querySelector('[data-slot="toggle-icon"]')?.hasAttribute("aria-hidden")).toBe(false);
    expect(button(host).getAttribute("aria-label")).toBeNull();
    expect(button(host).textContent).toBe("★");
  });

  it("names the button from ariaLabel or labelledBy", () => {
    const aria = render(<Toggle ariaLabel="Bold" icon={<span>B</span>} />);
    expect(button(aria).getAttribute("aria-label")).toBe("Bold");
    act(() => root?.unmount());
    root = undefined;
    document.body.innerHTML = "";

    const labelled = render(<Toggle labelledBy="bold-label" />);
    expect(button(labelled).getAttribute("aria-labelledby")).toBe("bold-label");
  });

  it("forwards the host's className and data-*", () => {
    const host = render(
      createElement(Toggle, {
        label: "Bold",
        className: "host-name",
        "data-testid": "t",
      }),
    );
    const element = button(host);
    expect(element.classList.contains("host-name")).toBe(true);
    expect(element.getAttribute("data-testid")).toBe("t");
  });

  it("renders the same markup on the server", () => {
    const markup = renderToString(<Toggle label="Bold" />);
    expect(markup).toContain("<button");
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).toContain("Bold");
  });

  it("renders a description icon as real SVG on the server", () => {
    const markup = renderToString(
      <Toggle
        label="Bold"
        icon={[{ tag: "svg", attrs: { viewBox: "0 0 16 16" }, children: [{ tag: "path", attrs: { d: "M0 0L8 8" } }] }]}
      />,
    );
    expect(markup).toContain("<svg");
    expect(markup).toContain("<path");
  });
});


describe("ToggleRootPart generated content", () => {
  it("lets host children replace the generated icon and label", () => {
    const host = render(
      <ToggleRootPart label="Bold" icon={<span data-glyph="">B</span>}>
        <em data-custom="">Custom</em>
      </ToggleRootPart>,
    );
    expect(host.querySelector("button")?.textContent).toBe("Custom");
    expect(host.querySelector("[data-custom]")).not.toBeNull();
    expect(host.querySelector("[data-glyph]")).toBeNull();
  });

  it("omits null, false and empty-array icon channels", () => {
    const host = render(<ToggleRootPart label="Bold" icon={null} />);
    expect(host.querySelector("button")?.textContent).toBe("Bold");
    expect(host.querySelector("button")?.querySelector("span")).toBeNull();

    rerender(<ToggleRootPart label="Bold" icon={false} />);
    expect(host.querySelector("button")?.textContent).toBe("Bold");
    expect(host.querySelector("button")?.querySelector("span")).toBeNull();

    rerender(<ToggleRootPart label="Bold" icon={[]} />);
    expect(host.querySelector("button")?.textContent).toBe("Bold");
    expect(host.querySelector("button")?.querySelector("span")).toBeNull();
  });

  it("renders React and description icons in its icon part", () => {
    const host = render(<ToggleRootPart label="Bold" icon={<span data-glyph="">B</span>} />);
    expect(host.querySelector("[data-glyph]")?.textContent).toBe("B");

    rerender(
      <ToggleRootPart label="Bold" icon={[{ tag: "span", attrs: { "data-description": "d" }, children: ["D"] }]} />,
    );
    expect(host.querySelector("[data-description]")?.textContent).toBe("D");
    expect(host.querySelector("button")?.textContent).toBe("DBold");
  });
});

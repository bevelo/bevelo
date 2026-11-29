// The icon adapter's option pass-through: size, stroke and labelling are facts
// in the generated SVG, not classes a host has to inspect.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Icon } from "../src/icon";

let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("Icon", () => {
  it("passes an explicit size and stroke width into the SVG", () => {
    const root = renderView(() => <Icon name="check" size={32} strokeWidth={1.5} />);
    const svg = root.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("32");
    expect(svg?.getAttribute("height")).toBe("32");
    expect(svg?.getAttribute("stroke-width")).toBe("1.5");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  it("uses the default size and exposes a label as an image", () => {
    const root = renderView(() => <Icon name="check" label="Complete" />);
    const svg = root.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("16");
    expect(svg?.getAttribute("role")).toBe("img");
    expect(svg?.getAttribute("aria-label")).toBe("Complete");
  });
});

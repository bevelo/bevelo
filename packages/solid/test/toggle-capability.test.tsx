// What the Solid toggle offers beyond the primitive's options: icon content in
// the icon part, and toggles composed into a group by value.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Toggle } from "../src/toggle";
import { ToggleGroupRootPart, ToggleGroupTogglePart } from "../src/toggle-group-parts";

let dispose: (() => void) | undefined;

function view(node: () => JSX.Element): HTMLDivElement {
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

describe("solid toggle capabilities", () => {
  it("capability(toggle.icon) renders icon content in the icon part, decorative beside a label", () => {
    const host = view(() => <Toggle label="Bold" icon={<svg class="glyph" />} />);
    const icon = host.querySelector<HTMLElement>('[data-part="icon"]')!;
    expect(icon.querySelector("svg.glyph")).not.toBeNull();
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(host.textContent).toBe("Bold");
  });

  it("capability(toggle.group) composes host-placed toggles into a group by value", () => {
    const reports: string[][] = [];
    const items = [
      { value: "bold", label: "Bold" },
      { value: "italic", label: "Italic" },
    ];
    const host = view(() => (
      <ToggleGroupRootPart items={items} type="multiple" label="Format" onChange={(next: string[]) => reports.push(next)}>
        <ToggleGroupTogglePart index={0}>
          <b>B</b>
        </ToggleGroupTogglePart>
        <ToggleGroupTogglePart index={1}>
          <i>I</i>
        </ToggleGroupTogglePart>
      </ToggleGroupRootPart>
    ));
    const toggles = [...host.querySelectorAll<HTMLElement>('[data-part="toggle"]')];
    toggles[1]!.click();
    expect(toggles[1]!.getAttribute("aria-pressed")).toBe("true");
    expect(reports).toEqual([["italic"]]);
  });
});

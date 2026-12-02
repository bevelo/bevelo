// What the Solid collapsible offers beyond the primitive's options: the
// controller and the composition parts.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  Collapsible,
  CollapsiblePanelPart,
  CollapsibleRootPart,
  CollapsibleTriggerPart,
  createCollapsibleController,
} from "../src/collapsible";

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

describe("solid collapsible capabilities", () => {
  it("capability(collapsible.controller) opens, closes and toggles through the controller", () => {
    const controller = createCollapsibleController();
    const host = view(() => <Collapsible label="Details" controller={controller}>{["Body"]}</Collapsible>);
    const trigger = () => host.querySelector<HTMLElement>('[data-part="trigger"]')!;
    controller.open();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    controller.toggle();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    controller.setOpen(true);
    expect(host.querySelector('[data-part="panel"]')?.textContent).toBe("Body");
    controller.close();
    expect(host.querySelector('[data-part="panel"]')).toBeNull();
  });

  it("capability(collapsible.parts) composes a host-placed trigger and panel that keep the disclosure contract", () => {
    const opened: boolean[] = [];
    const host = view(() => (
      <CollapsibleRootPart onOpenChange={(next: boolean) => opened.push(next)}>
        <CollapsibleTriggerPart class="mine">Toggle</CollapsibleTriggerPart>
        <CollapsiblePanelPart>Content</CollapsiblePanelPart>
      </CollapsibleRootPart>
    ));
    const trigger = host.querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.className).toBe("mine");
    trigger.click();
    expect(opened).toEqual([true]);
    const panel = host.querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.textContent).toBe("Content");
    expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
  });
});

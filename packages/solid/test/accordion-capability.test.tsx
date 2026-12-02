// What the Solid accordion offers beyond the primitive's options: the
// controller and the composition parts.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { AccordionItem } from "@bevelo/core";
import {
  Accordion,
  AccordionItemPart,
  AccordionPanelPart,
  AccordionRootPart,
  AccordionTriggerPart,
  createAccordionController,
} from "../src/accordion";

const items: AccordionItem[] = [
  { value: "a", label: "A", content: ["Body A"] },
  { value: "b", label: "B" },
];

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

describe("solid accordion capabilities", () => {
  it("capability(accordion.controller) opens, closes and opens every item through the controller", () => {
    const reports: string[][] = [];
    const controller = createAccordionController();
    const host = view(() => (
      <Accordion items={items} type="multiple" controller={controller} onChange={(next) => reports.push(next)} />
    ));
    const expanded = () =>
      [...host.querySelectorAll('[data-part="trigger"]')].map((el) => el.getAttribute("aria-expanded"));
    controller.open("a");
    expect(expanded()).toEqual(["true", "false"]);
    controller.openAll();
    expect(expanded()).toEqual(["true", "true"]);
    controller.close("a");
    controller.closeAll();
    expect(expanded()).toEqual(["false", "false"]);
    expect(reports).toEqual([["a"], ["a", "b"], ["b"], []]);
  });

  it("capability(accordion.parts) composes host-placed rows that keep the disclosure contract", () => {
    const host = view(() => (
      <AccordionRootPart items={items}>
        <AccordionItemPart index={0}>
          <h4>
            <AccordionTriggerPart index={0}>
              <em>Rich A</em>
            </AccordionTriggerPart>
          </h4>
          <AccordionPanelPart index={0}>Composed body</AccordionPanelPart>
        </AccordionItemPart>
      </AccordionRootPart>
    ));
    const trigger = host.querySelector<HTMLElement>('[data-part="trigger"]')!;
    expect(trigger.querySelector("em")?.textContent).toBe("Rich A");
    trigger.click();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const panel = host.querySelector<HTMLElement>('[data-part="panel"]')!;
    expect(panel.textContent).toBe("Composed body");
    expect(panel.getAttribute("aria-labelledby")).toBe(trigger.id);
  });
});

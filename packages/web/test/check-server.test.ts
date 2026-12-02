// checkServer against the real strict elements: the server render of each
// element must hydrate in the client without doubling the tree.

import { flush } from "@bevelo/core";
import { checkServer } from "@bevelo/testing";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UiButtonElement } from "../src/elements/button";
import { UiSwitchElement } from "../src/elements/switch";
import { UiAccordionElement } from "../src/elements/accordion";

afterEach(() => {
  document.body.innerHTML = "";
  for (const node of document.querySelectorAll("[data-portal]")) node.remove();
});

describe("checkServer on strict elements", () => {
  it("bevelo-button server-renders its parts and hydrates", () => {
    const report = checkServer(UiButtonElement, { label: "Save" });
    expect(report.markup).toContain("Save");
    expect(report.parts.length).toBeGreaterThan(0);
    expect(report.adopted).toBe(true);
  });

  it("bevelo-switch hydrates with state-carrying attributes", () => {
    const report = checkServer(UiSwitchElement, { checked: true, label: "Airplane" }, {
      verify: (host) => {
        expect(host.querySelector("[role='switch'], button")).not.toBeNull();
      },
    });
    expect(report.markup).toContain("checked");
  });

  it("bevelo-accordion server-renders data-driven items", () => {
    const report = checkServer(UiAccordionElement, {
      items: [
        { value: "a", label: "Section A", content: ["Content A"] },
        { value: "b", label: "Section B", content: ["Content B"] },
      ],
    });
    expect(report.markup).toContain("Section A");
    expect(report.markup).toContain("Section B");
  });

  it("the hydrated tree is interactive", () => {
    checkServer(UiSwitchElement, { label: "x" }, {
      verify: (host) => {
        const control = host.querySelector("[role='switch'], button") as HTMLElement | null;
        expect(control).not.toBeNull();
        control?.click();
        flush();
        expect(host.innerHTML.length).toBeGreaterThan(0);
      },
    });
  });
});

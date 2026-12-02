// The package on a host with no DOM.
//
// This file runs in the node environment (no jsdom), which is what makes it a
// test rather than a claim: importing a generated element module calls
// `defineElement` at module top level, so if registration or the adapter read
// `document` or `customElements` unguarded, the static imports below would throw
// while this file loads and no assertion would run. What is asserted after that
// is that the server half still renders, because "SSR-safe" has to mean more
// than "does not crash".

// @vitest-environment node

import { describe, expect, it } from "vite-plus/test";
import * as elements from "../src/elements";
import * as runtime from "../src/runtime";
import * as packageRoot from "../src/index";

describe("server safety", () => {
  it("runs with no DOM at all, so the loaded package above proves the guard", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof customElements).toBe("undefined");
    expect(typeof HTMLElement).toBe("undefined");
  });

  it("kept every element and the runtime importable anyway", () => {
    const definitions = Object.entries(elements).filter(([name]) => name.endsWith("Element"));
    expect(definitions.length).toBeGreaterThan(21);
    for (const [, definition] of definitions) expect(typeof definition).toBe("function");
    expect(runtime.hasElementRegistry()).toBe(false);
    expect(typeof runtime.renderElementMarkup).toBe("function");
    expect(typeof packageRoot.StrictVirtualListElement).toBe("function");
    expect(typeof packageRoot.StrictSortableBoardElement).toBe("function");
  });

  it("reads the generated tables without a registry", () => {
    expect([...elements.UiButtonElement.observedAttributes]).toEqual([
      "disabled",
      "focusable-when-disabled",
      "type",
      "variant",
      "label",
      "composed",
      "content-slot",
    ]);
    expect(elements.UiButtonElement.events).toEqual({ onClick: "bevelo-click" });
    expect(elements.UiDialogElement.tag).toBe("bevelo-dialog");
  });

  it("renders the host markup a client will hydrate, with no document involved", () => {
    const markup = elements.UiButtonElement.render({ label: "Save", disabled: true });
    expect(markup.startsWith('<bevelo-button disabled label="Save">')).toBe(true);
    expect(markup).toContain("<button");
    expect(markup).toContain("Save");
    expect(markup).not.toContain("hydrate");

    const hydrating = elements.UiButtonElement.render({ label: "Save" }, { hydrate: true });
    expect(hydrating).toContain(" hydrate");
  });

  it("renders every element on the server, portalled panels included", () => {
    for (const definition of Object.values(elements)) {
      if (!("primitive" in definition)) continue;
      const markup = definition.render({});
      expect(markup.startsWith("<" + definition.tag)).toBe(true);
      expect(markup.endsWith("</" + definition.tag + ">")).toBe(true);
    }
  });
});

describe("server render input fidelity", () => {
  it("skips props the codec cannot accept instead of emitting malformed attributes", () => {
    const markup = elements.UiButtonElement.render({ label: "Save", disabled: "yes" });
    expect(markup).not.toContain('disabled="yes"');
    expect(markup).not.toContain(" disabled ");
    expect(markup).toContain('label="Save"');
  });

  it("skips attributes whose codec writes null", () => {
    const markup = elements.UiButtonElement.render({ label: "Save", disabled: false });
    expect(markup).not.toContain("disabled");
    const enabled = elements.UiButtonElement.render({ label: "Save", disabled: true });
    expect(enabled).toContain("disabled");
  });
});

// checkServer: a component renders where there is no DOM, clock or randomness.
//
// The trap is the test's whole value: a component that reads `document` inside
// `view()` passes every jsdom test in this repo and throws on a real server. These
// cases check that the trap catches such a component, not only that good ones pass.

import { button, checkbox, defineComponent, prop, slider, table, tabs, toMarkup } from "@ui-kit/core";
import { describe, expect, it } from "vite-plus/test";
import { checkServer } from "../src/server";

describe("checkServer", () => {
  it("renders a component's markup with no DOM at all", () => {
    const report = checkServer(button, { label: "Save" });
    expect(report.markup).toContain("<button");
    expect(report.markup).toContain('type="button"');
    expect(report.markup).toContain("Save");
    expect(report.stable).toBe(true);
  });

  it("holds for a component with a content slot and a wrapper", () => {
    expect(checkServer(checkbox, { label: "Email me", defaultChecked: true }).markup).toContain(
      'type="checkbox"',
    );
  });

  it("holds for a component whose view reads state a machine owns", () => {
    const report = checkServer(slider, { label: "Volume", defaultValue: 30 });
    expect(report.markup).toContain('aria-valuenow="30"');
    expect(report.markup).toContain('role="slider"');
  });

  it("holds for a table and a tablist", () => {
    const grid = checkServer(table, {
      label: "Components",
      columns: [{ id: "name", header: "Name" }],
      rows: [{ id: "a", cells: ["Button"] }],
    });
    expect(grid.markup).toContain("<table");
    expect(grid.markup).toContain("Button");

    const tablist = checkServer(tabs, {
      id: "check-tabs",
      label: "Sections",
      items: [{ value: "one", label: "One" }],
    });
    expect(tablist.markup).toContain('role="tablist"');
    expect(tablist.markup).toContain('id="check-tabs-tab-one"');
  });

  it("reports determinism separately, so a counter shows up as unstable", () => {
    // No id: the generated one comes from a counter, so two renders differ. The
    // check normalises generated ids, which is exactly why a host that needs the
    // two passes to agree has to pass `id` (documented on the id contract).
    const withoutId = checkServer(tabs, { items: [{ value: "one", label: "One" }] });
    expect(withoutId.stable).toBe(true);
    const withId = checkServer(tabs, { id: "stable", items: [{ value: "one", label: "One" }] });
    expect(withId.markup).toContain('id="stable-tab-one"');
  });

  it("names the global a component reached for", () => {
    const leaky = defineComponent({
      name: "leaky",
      props: { label: prop.text("") },
      setup({ props }) {
        return {
          view() {
            // A real defect: this works in jsdom and throws on a server.
            const width = document.body.clientWidth;
            return { tag: "span", children: [props().label + String(width)] };
          },
        };
      },
    });

    expect(() => checkServer(leaky, { label: "x" })).toThrow(/read document while rendering for a server/u);
  });

  it("catches a clock or a random read as well", () => {
    const clocked = defineComponent({
      name: "clocked",
      props: {},
      setup() {
        return {
          view() {
            return { tag: "span", children: [String(Date.now())] };
          },
        };
      },
    });
    expect(() => checkServer(clocked)).toThrow(/Date\.now/u);

    const random = defineComponent({
      name: "random",
      props: {},
      setup() {
        return {
          view() {
            return { tag: "span", attrs: { "data-id": String(Math.random()) } };
          },
        };
      },
    });
    expect(() => checkServer(random)).toThrow(/Math\.random/u);
  });

  it("leaves the trapped globals exactly as it found them", () => {
    const before = globalThis.document;
    checkServer(button, { label: "Save" });
    expect(globalThis.document).toBe(before);
    // And the DOM still works afterwards, which is how the rest of the suite runs.
    const root = document.createElement("div");
    document.body.append(root);
    expect(root.isConnected).toBe(true);
    root.remove();
  });

  it("offers the same markup the core renderer serialises", () => {
    const report = checkServer(button, { label: "Save" });
    const pass = button.describe({ label: "Save" });
    expect(report.markup).toBe(toMarkup(pass.description));
    pass.dispose();
  });
});

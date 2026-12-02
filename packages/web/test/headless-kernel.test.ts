import { afterEach, describe, expect, it } from "vite-plus/test";
import { definePrimitive } from "@bevelo/core";
import { defineStrictElement, portalContainerOf } from "../src/strict/element";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("web strict element kernel contract", () => {
  it("derives bindings from schema, isolates per-instance portal containers, and runs live/bind hooks", () => {
    const boundNodes: HTMLElement[] = [];
    const probePrimitive = definePrimitive<
      { open?: boolean; label?: string },
      { open: boolean; label: string; highlighted: number },
      { highlight(index: number): void }
    >({
      name: "web-kernel-probe",
      options: {
        open: "boolean",
        label: "string",
      },
      defaults: { open: false, label: "Box" },
      live: ["highlighted"],
      state: (opts) => ({
        open: opts.open ?? false,
        label: opts.label ?? "Box",
        highlighted: 0,
      }),
      sync: (opts) => ({
        open: opts.open ?? false,
        label: opts.label ?? "Box",
      }),
      api: ({ set }) => ({
        highlight: (index) => set({ highlighted: index }),
      }),
      slots: () => ({
        panel: {
          tag: "div",
          role: "dialog",
          live: (s) => ({ "data-highlighted": String(s.highlighted) }),
          attrs: (s) => ({ "aria-label": s.label, "data-open": String(s.open) }),
          bind: (el) => {
            boundNodes.push(el);
            return () => {
              const i = boundNodes.indexOf(el);
              if (i >= 0) boundNodes.splice(i, 1);
            };
          },
        },
      }),
    });

    const ProbeEl = defineStrictElement(probePrimitive, {
      tag: "bevelo-kernel-probe-test",
      events: {},
      compose: ({ part }) => {
        const panel = part("panel");
        if (panel !== null && typeof panel === "object") {
          (panel as { portal?: boolean }).portal = true;
        }
        return [panel];
      },
    });

    const first = document.createElement("bevelo-kernel-probe-test") as InstanceType<typeof ProbeEl>;
    first.setAttribute("label", "First");
    first.setAttribute("open", "");
    const second = document.createElement("bevelo-kernel-probe-test") as InstanceType<typeof ProbeEl>;
    second.setAttribute("label", "Second");
    document.body.append(first, second);

    const portal1 = portalContainerOf(first);
    const portal2 = portalContainerOf(second);
    expect(portal1).toBeDefined();
    expect(portal2).toBeDefined();
    expect(portal1).not.toBe(portal2);
    expect(portal1?.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("First");
    expect(portal2?.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("Second");
    expect(boundNodes).toHaveLength(2);

    first.api.highlight(7);
    expect(portal1?.querySelector('[role="dialog"]')?.getAttribute("data-highlighted")).toBe("7");
    expect(portal2?.querySelector('[role="dialog"]')?.getAttribute("data-highlighted")).toBe("0");

    first.remove();
    expect(portalContainerOf(first)).toBeUndefined();
    expect(boundNodes).toHaveLength(1);
    second.remove();
    expect(boundNodes).toHaveLength(0);
  });

  it("preserves DOM node identity when strict keyed children reorder", async () => {
    const { patch } = await import("../src/strict/render");
    const container = document.createElement("ul");
    document.body.append(container);
    const state = { children: [] as never[] };
    const row = (id: string) => ({
      tag: "li",
      key: id,
      attrs: { "data-id": id },
      children: [id],
    });
    patch(container, [row("a"), row("b"), row("c")], state, document);
    const nodes = [...container.children];
    expect(nodes.map((n) => n.getAttribute("data-id"))).toEqual(["a", "b", "c"]);

    patch(container, [row("b"), row("c"), row("a")], state, document);
    const reordered = [...container.children];
    expect(reordered.map((n) => n.getAttribute("data-id"))).toEqual(["b", "c", "a"]);
    expect(reordered[0]).toBe(nodes[1]);
    expect(reordered[1]).toBe(nodes[2]);
    expect(reordered[2]).toBe(nodes[0]);
  });
});

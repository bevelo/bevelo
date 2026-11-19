// Light-DOM part adoption: a host's `data-part` children take the kit part's
// place, carry its contract, and come home on disconnect.

import { atom, defineComponent, flush, prop } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
import { defineElement } from "../src/element";

const parted = defineComponent({
  name: "parted",
  props: {
    label: prop.text("hi"),
    onTick: prop.fn<() => void>(),
  },
  setup({ props }) {
    const state = atom("idle");
    return {
      api: {
        tick(): void {
          state.set(state() === "idle" ? "live" : "idle");
          props.peek().onTick?.();
        },
      },
      view() {
        const p = props();
        return {
          tag: "div",
          attrs: { "data-slot": "parted" },
          children: [
            {
              tag: "span",
              attrs: {
                "data-part": "badge",
                "data-state": state(),
                "data-label": p.label,
              },
              children: ["kit"],
            },
          ],
        };
      },
    };
  },
});

const Parted = defineElement(parted, { tag: "ui-parted" });

let el: InstanceType<typeof Parted> | undefined;
afterEach(() => {
  el?.remove();
  el = undefined;
  document.body.innerHTML = "";
});

function mount(): InstanceType<typeof Parted> {
  el = document.createElement("ui-parted") as InstanceType<typeof Parted>;
  document.body.append(el);
  return el;
}

describe("web part adoption", () => {
  it("a data-part child takes the kit part's contract and position", async () => {
    const badge = document.createElement("em");
    badge.setAttribute("data-part", "badge");
    badge.textContent = "host";
    const fresh = document.createElement("ui-parted") as InstanceType<typeof Parted>;
    fresh.append(badge);
    document.body.append(fresh);
    el = fresh;

    // The host element is the visible part now; the kit's is concealed.
    expect(badge.parentElement?.getAttribute("data-slot")).toBe("parted");
    expect(badge.getAttribute("data-state")).toBe("idle");
    expect(badge.getAttribute("data-label")).toBe("hi");
    const kitBadge = [...fresh.querySelectorAll<HTMLElement>('[data-part="badge"]')].find(
      (el) => el !== badge,
    );
    expect(kitBadge?.hasAttribute("hidden")).toBe(true);

    // State changes reach the host element through the concealed kit part's
    // live description — the projection is not a snapshot.
    fresh.api.tick();
    flush();
    await tick();
    expect(badge.getAttribute("data-state")).toBe("live");
    fresh.api.tick();
    flush();
    await tick();
    expect(badge.getAttribute("data-state")).toBe("idle");
  });

  it("restores the host element and lifts concealment on disconnect", () => {
    const badge = document.createElement("em");
    badge.setAttribute("data-part", "badge");
    const host = document.createElement("ui-parted") as InstanceType<typeof Parted>;
    host.append(badge);
    document.body.append(host);
    el = host;
    expect(host.querySelector('[data-part="badge"]')).toBe(badge);

    host.remove();
    expect(badge.parentElement).toBe(host);
    // The instance element is gone; what remains is the host's own markup,
    // unconcealed and unprojected.
    expect(badge.hasAttribute("hidden")).toBe(false);
  });
});

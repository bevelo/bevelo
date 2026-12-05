// What the form controls offer beyond their primitives' options, on Svelte: the
// imperative api a component instance exports, form-carrier attributes,
// compound groups and custom rendering.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Switch from "../src/switch.svelte";

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

/** Mounts `component` and returns its target and its exports. */
function mountView<Exports>(component: unknown, props: Record<string, unknown> = {}): { view: HTMLDivElement; exports: Exports } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as typeof Switch, { target, props }) as unknown as Record<string, unknown>;
  apps.push(app);
  flushSync();
  return { view: target, exports: app as Exports };
}

describe("capability parity: Svelte form controls", () => {
  it("capability(switch.controller) toggles and sets through the exported api", () => {
    const onChange = vi.fn();
    const { view, exports } = mountView<{ api(): { toggle(): void; checked(): boolean; setChecked(next: boolean): void } }>(Switch, {
      ariaLabel: "Wi-Fi",
      onChange,
    });
    exports.api().toggle();
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    expect(exports.api().checked()).toBe(true);
    expect(view.querySelector("[role='switch']")?.getAttribute("aria-checked")).toBe("true");
    exports.api().setChecked(false);
    flushSync();
    expect(view.querySelector("[role='switch']")?.getAttribute("aria-checked")).toBe("false");
  });

  it("capability(switch.required) marks the form carrier required", () => {
    const { view } = mountView(Switch, { ariaLabel: "Terms", name: "terms", required: true });
    const carrier = view.querySelector("input") as HTMLInputElement;
    expect(carrier.required).toBe(true);
    expect(carrier.checkValidity()).toBe(false);
    expect(view.querySelector("[role='switch']")?.hasAttribute("required")).toBe(false);
  });
});

// What NumberInput offers beyond its primitive's options, on Svelte.
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import NumberInput from "../src/number-input.svelte";
import ScrubHarness from "./number-input-scrub-harness.svelte";

type Api = { focus(): void; increment(options?: number | { large?: boolean }): void; decrement(options?: number | { large?: boolean }): void; setValue(next: number | null): void; getValue(): number | null };

const apps: Array<Record<string, unknown>> = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await unmount(app as never);
  flushSync();
  document.body.innerHTML = "";
});

function mountView(component: unknown, props: Record<string, unknown>): { view: HTMLDivElement; api: () => Api } {
  const target = document.createElement("div");
  document.body.append(target);
  const app = mount(component as typeof NumberInput, { target, props }) as unknown as { api(): Api };
  apps.push(app as never);
  flushSync();
  return { view: target, api: () => app.api() };
}

function drag(area: Element, from: number, to: number): void {
  const make = (type: string, clientX: number): Event => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 });
    Object.defineProperty(event, "pointerId", { value: 1 });
    return event;
  };
  area.dispatchEvent(make("pointerdown", from));
  area.dispatchEvent(make("pointermove", to));
  area.dispatchEvent(make("pointerup", to));
}

describe("capability parity: Svelte NumberInput", () => {
  it("capability(number-input.controller) steps, sets, reads and focuses through the exported api", () => {
    const onChange = vi.fn();
    const { view, api } = mountView(NumberInput, { defaultValue: 10, step: 1, largeStep: 5, label: "Qty", onChange });

    api().increment();
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(11, expect.anything());
    api().increment({ large: true });
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(16, expect.anything());
    api().decrement(2);
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(14, expect.anything());
    api().setValue(3);
    flushSync();
    expect(api().getValue()).toBe(3);
    api().focus();
    expect(document.activeElement).toBe(view.querySelector("input:not([type='hidden'])"));

  });

  it("capability(number-input.form) joins the hidden carrier to a form elsewhere", () => {
    const { view } = mountView(NumberInput, { name: "qty", form: "order", defaultValue: 2, label: "Qty" });
    const carrier = view.querySelector("input[type='hidden']") as HTMLInputElement;
    expect(carrier.getAttribute("form")).toBe("order");
    expect(carrier.name).toBe("qty");
  });

  it("capability(number-input.scrub) steps the value as a scrub area is dragged", () => {
    const onChange = vi.fn();
    const { view } = mountView(ScrubHarness, { onChange });

    const area = view.querySelector("[data-slot='number-input-scrub-area'], [slot='scrub-area']") as HTMLElement;
    drag(area, 100, 124);
    flushSync();
    expect(onChange).toHaveBeenLastCalledWith(13, expect.anything());

  });
});

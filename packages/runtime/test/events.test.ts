// Event subscription helper: adds listeners and removes them with matching capture.

import { describe, expect, it, vi } from "vite-plus/test";
import { listen } from "../src/events";

describe("listen", () => {
  it("registers, invokes, and idempotently disposes on an EventTarget", () => {
    const target = new EventTarget();
    const calls: string[] = [];
    const off = listen(target, "ping", (event) => {
      calls.push(event.type);
    });

    target.dispatchEvent(new Event("ping"));
    expect(calls).toEqual(["ping"]);

    off();
    off();
    target.dispatchEvent(new Event("ping"));
    expect(calls).toEqual(["ping"]);
  });

  it("removes capture listeners with matching boolean or object capture flags", () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    const spyTarget = { addEventListener, removeEventListener } as unknown as EventTarget;
    const handler = vi.fn();

    const offBoolean = listen(spyTarget, "click", handler, true);
    expect(addEventListener).toHaveBeenCalledWith("click", handler, true);
    offBoolean();
    expect(removeEventListener).toHaveBeenCalledWith("click", handler, true);

    const options = { capture: true, passive: true } as const;
    const offObject = listen(spyTarget, "pointerdown", handler, options);
    expect(addEventListener).toHaveBeenCalledWith("pointerdown", handler, options);
    offObject();
    expect(removeEventListener).toHaveBeenCalledWith("pointerdown", handler, true);
  });
});

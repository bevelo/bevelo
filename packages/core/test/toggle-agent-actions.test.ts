import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, query, resetAgentRefs } from "../src/agent";
import { bindPart } from "../src/kernel/bind";
import { togglePrimitive } from "../src/primitives/toggle";

afterEach(() => {
  document.body.innerHTML = "";
  resetAgentRefs();
});

describe("toggle agent actions", () => {
  it("offers a toggle's press, which reports the change, and not its setPressed", async () => {
    const onChange = vi.fn();
    const toggle = togglePrimitive({ label: "Pin to top", onChange });
    const button = document.createElement("button");
    button.textContent = "Pin to top";
    document.body.append(button);
    const bound = bindPart(toggle, "root", button);
    toggle.wake();
    bound.sync();
    // An adapter writes the part's props on each revision; here the test does.
    toggle.subscribe(() => button.setAttribute("aria-pressed", String(toggle.get().pressed)));

    const node = query({ text: "Pin to top" })[0];
    expect(node?.actions).toEqual(["press()"]);
    const silent = await act({ kind: "invoke", target: "Pin to top", action: "setPressed", args: [true] });
    expect(silent.ok).toBe(false);
    const pressed = await act({ kind: "invoke", target: "Pin to top", action: "press" });
    expect(pressed.ok).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));
    bound.dispose();
    toggle.dispose();
  });
});

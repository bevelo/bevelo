// Fifteenth composition proof: a host-owned details-like disclosure with no
// primitive. The host owns whether the panel remains in its render tree; the
// behavior owns trigger activation, ARIA, phase, hidden and inert.

import { bindDisclosure } from "@ui-kit/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

function renderDisclosure(options: Parameters<typeof bindDisclosure>[2] = {}) {
  const trigger = document.createElement("button");
  trigger.textContent = "More";
  const panel = document.createElement("div");
  panel.textContent = "Details";
  document.body.append(trigger, panel);
  const disclosure = bindDisclosure(trigger, panel, options);
  return { trigger, panel, disclosure };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("disclosure composition", () => {
  it("wires the relationship and starts closed without owning the host markup", () => {
    const { trigger, panel, disclosure } = renderDisclosure();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
    expect(panel.id).not.toBe("");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(panel.hasAttribute("inert")).toBe(true);
    expect(disclosure.presence().mounted).toBe(false);
    expect(panel.isConnected).toBe(true);
  });

  it("opens through an opening phase and settles open after the panel motion", () => {
    const { trigger, panel, disclosure } = renderDisclosure();
    trigger.click();
    expect(disclosure.open()).toBe(true);
    expect(disclosure.phase()).toBe("opening");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.hasAttribute("inert")).toBe(false);

    vi.advanceTimersByTime(200);
    expect(disclosure.phase()).toBe("open");
    expect(disclosure.presence()).toMatchObject({ state: "open", hidden: false, inert: false });
  });

  it("closes through an inert closing phase, then reaches hidden closed", () => {
    const { trigger, panel, disclosure } = renderDisclosure({ defaultOpen: true });
    trigger.click();
    expect(disclosure.phase()).toBe("closing");
    expect(panel.getAttribute("data-state")).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(panel.hasAttribute("inert")).toBe(true);

    vi.advanceTimersByTime(200);
    expect(disclosure.phase()).toBe("closed");
    expect(panel.hasAttribute("hidden")).toBe(true);
  });

  it("reopening during the exit cancels that exit instead of letting it close", () => {
    const { trigger, panel, disclosure } = renderDisclosure({ defaultOpen: true });
    trigger.click();
    expect(disclosure.phase()).toBe("closing");
    trigger.click();
    expect(disclosure.phase()).toBe("opening");
    vi.advanceTimersByTime(200);
    expect(disclosure.phase()).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);
  });

  it("animate false skips intermediate phases", () => {
    const { trigger, disclosure } = renderDisclosure({ animate: false });
    trigger.click();
    expect(disclosure.phase()).toBe("open");
    trigger.click();
    expect(disclosure.phase()).toBe("closed");
  });

  it("a controlled request is reported, then applied only when the host refreshes", () => {
    let open = false;
    const requests: boolean[] = [];
    const { trigger, disclosure } = renderDisclosure({
      open: () => open,
      onOpenChange: (next) => requests.push(next),
    });
    trigger.click();
    expect(requests).toEqual([true]);
    expect(disclosure.open()).toBe(false);
    expect(disclosure.phase()).toBe("closed");

    open = true;
    disclosure.refresh();
    expect(disclosure.phase()).toBe("opening");
  });

  it("refreshing an unchanged controlled value does not restart its settle wait", () => {
    let open = false;
    const { disclosure } = renderDisclosure({ open: () => open });
    open = true;
    disclosure.refresh();
    expect(disclosure.phase()).toBe("opening");
    vi.advanceTimersByTime(100);
    disclosure.refresh();
    vi.advanceTimersByTime(100);
    expect(disclosure.phase()).toBe("open");
  });

  it("a disabled trigger does not toggle", () => {
    const { trigger, disclosure } = renderDisclosure();
    trigger.setAttribute("aria-disabled", "true");
    trigger.click();
    expect(disclosure.open()).toBe(false);
  });
});

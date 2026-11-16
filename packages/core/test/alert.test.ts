import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { alert } from "../src/components/alert";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof alert>[0] = {}) {
  const instance = alert(options);
  document.body.append(instance.element);
  return instance;
}

describe("alert severity", () => {
  it("waits its turn for an informational note", () => {
    const element = mount({ variant: "info" }).element;
    expect(element.getAttribute("role")).toBe("status");
    expect(element.getAttribute("aria-live")).toBe("polite");
  });

  it("interrupts for a warning and an error", () => {
    for (const variant of ["warning", "destructive"] as const) {
      const element = mount({ variant }).element;
      expect(element.getAttribute("role")).toBe("alert");
      expect(element.getAttribute("aria-live")).toBe("assertive");
    }
  });

  it("renders only the parts it was given", () => {
    const bare = mount().element;
    expect(bare.querySelector("[data-slot=alert-title]")).toBeNull();
    expect(bare.querySelector("[data-slot=alert-description]")).toBeNull();
    const full = mount({ title: "Saved", description: "It is on disk." }).element;
    expect(full.querySelector("[data-slot=alert-title]")?.textContent).toBe("Saved");
    expect(full.querySelector("[data-slot=alert-description]")?.textContent).toBe("It is on disk.");
  });

  it("hides a leading icon from the accessibility tree", () => {
    const element = mount({ leading: [{ tag: "svg", attrs: { "data-icon": "check" } }] }).element;
    expect(element.querySelector("[data-slot=alert-icon]")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});

describe("alert dismissal", () => {
  it("reports one dismissal from the close button and stays gone", () => {
    const onDismiss = vi.fn();
    const instance = mount({ dismissible: true, onDismiss });
    const close = instance.element.querySelector<HTMLButtonElement>("[data-slot=alert-close]");
    expect(close?.getAttribute("aria-label")).toBe("Dismiss");
    close?.click();
    settle();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(instance.api.dismissed).toBe(true);
    expect(instance.element.hasAttribute("hidden")).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("dismissed");
    close?.click();
    instance.api.dismiss();
    settle();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("dismisses from the api when no button was rendered", () => {
    const onDismiss = vi.fn();
    const instance = mount({ onDismiss });
    expect(instance.element.querySelector("[data-slot=alert-close]")).toBeNull();
    instance.api.dismiss();
    settle();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(instance.element.hasAttribute("hidden")).toBe(true);
  });

  it("keeps a host-provided close label and drops an empty one", () => {
    const custom = mount({ dismissible: true, closeLabel: "Close message" }).element;
    expect(custom.querySelector("[data-slot=alert-close]")?.getAttribute("aria-label")).toBe(
      "Close message",
    );
    const nameless = mount({ dismissible: true, closeLabel: "" }).element;
    expect(nameless.querySelector("[data-slot=alert-close]")?.hasAttribute("aria-label")).toBe(
      false,
    );
  });

  it("does not re-dismiss after the element is disposed", () => {
    const onDismiss = vi.fn();
    const instance = mount({ onDismiss });
    instance.dispose();
    instance.api.dismiss();
    settle();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

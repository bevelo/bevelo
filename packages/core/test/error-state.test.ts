import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { errorState } from "../src/components/error-state";

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof errorState>[0] = {}) {
  const instance = errorState(options);
  document.body.append(instance.element);
  return instance;
}

describe("error-state", () => {
  it("announces itself assertively, unlike an empty state", () => {
    const element = mount().element;
    expect(element.getAttribute("role")).toBe("alert");
    expect(element.getAttribute("aria-live")).toBe("assertive");
    expect(element.getAttribute("data-slot")).toBe("error-state");
  });

  it("renders the shared layout under its own parts", () => {
    const element = mount({ title: "Could not load", description: "Try later." }).element;
    expect(element.querySelector("[data-slot=error-state-title]")?.textContent).toBe(
      "Could not load",
    );
    expect(element.querySelector("[data-slot=error-state-description]")?.textContent).toBe(
      "Try later.",
    );
  });

  it("renders no retry button until it can do something", () => {
    const element = mount().element;
    expect(element.querySelector("[data-slot=error-state-retry]")).toBeNull();
    expect(element.querySelector("[data-slot=error-state-action]")).toBeNull();
  });

  it("reports a retry and keeps the button's name from its label", () => {
    const onRetry = vi.fn();
    const instance = mount({ onRetry, retryLabel: "Load again" });
    const button = instance.element.querySelector<HTMLButtonElement>(
      "[data-slot=error-state-retry]",
    );
    expect(button?.textContent).toBe("Load again");
    expect(button?.getAttribute("aria-label")).toBe("Load again");
    button?.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("does not label the retry twice when the label is empty", () => {
    const element = mount({ onRetry: () => {}, retryLabel: "" }).element;
    expect(element.querySelector("[data-slot=error-state-retry]")?.hasAttribute("aria-label")).toBe(
      false,
    );
  });

  it("holds the host's content in a slot between the title and the description", () => {
    const instance = mount({ description: "d" });
    expect(instance.slots?.content).toBe(
      instance.element.querySelector("[data-slot=content]"),
    );
  });

  it("keeps further actions beside the retry", () => {
    const element = mount({ onRetry: () => {}, action: [{ tag: "a", children: ["Docs"] }] })
      .element;
    const action = element.querySelector("[data-slot=error-state-action]");
    expect(action?.querySelector("button")).not.toBeNull();
    expect(action?.querySelector("a")?.textContent).toBe("Docs");
  });
});

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { iconButton } from "../src/components/icon-button";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

function mount(options: Parameters<typeof iconButton>[0] = {}) {
  const instance = iconButton(options);
  document.body.append(instance.element);
  settle();
  return instance;
}

const hosted = (element: Element): HTMLButtonElement =>
  element.querySelector("button") as HTMLButtonElement;

describe("icon-button", () => {
  it("hosts a real button rather than drawing a second one", () => {
    const instance = mount({ label: "Close", children: [{ tag: "span", attrs: { "data-icon": "x" } }] });
    const button = hosted(instance.element);
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.querySelector("[data-icon=x]")).not.toBeNull();
    // The wrapper takes no space; the button is the layout.
    expect(instance.element.getAttribute("style")).toContain("display: contents");
  });

  it("publishes the button's content slot, so framework content lands in it", () => {
    const instance = mount({ label: "Close" });
    const slot = hosted(instance.element).querySelector("[data-slot=content]");
    expect(instance.slots?.content).toBe(slot);
  });

  it("writes the name, size and variant a button has no prop for", () => {
    const instance = mount({ label: "Close", size: "lg", variant: "outline" });
    const button = hosted(instance.element);
    expect(button.getAttribute("aria-label")).toBe("Close");
    // The hosted button keeps its own slot: the icon variant is the wrapper's attribute, because
    // overwriting data-slot here would strip the button's own styles from the thing it styles.
    expect(button.getAttribute("data-slot")).toBe("button");
    // The wrapper is the instance's own element, so the marker is on it rather than inside it.
    expect(instance.element.hasAttribute("data-icon-button")).toBe(true);
    expect(button.getAttribute("data-size")).toBe("lg");
    expect(button.getAttribute("data-variant")).toBe("outline");
  });

  it("reports a press through the hosted button", () => {
    const onClick = vi.fn();
    const instance = mount({ label: "Close", onClick });
    hosted(instance.element).click();
    expect(onClick).toHaveBeenCalledTimes(1);
    instance.api.press();
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("carries the pressed state only while it is pressed", () => {
    const instance = mount({ label: "Bold", active: true });
    const button = hosted(instance.element);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.hasAttribute("data-active")).toBe(true);
    instance.update({ label: "Bold", active: false });
    settle();
    expect(button.hasAttribute("aria-pressed")).toBe(false);
    expect(button.hasAttribute("data-active")).toBe(false);
  });

  it("relays disabled to the native attribute", () => {
    const onClick = vi.fn();
    const instance = mount({ label: "Close", disabled: true, onClick });
    const button = hosted(instance.element);
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    button.click();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("exposes the button's pending and error state", async () => {
    let resolve!: () => void;
    const instance = mount({
      label: "Sync",
      onClick: () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    });
    hosted(instance.element).click();
    settle();
    expect(instance.api.pending).toBe(true);
    resolve();
    await Promise.resolve();
    await Promise.resolve();
    settle();
    expect(instance.api.pending).toBe(false);
  });

  it("forwards the form type so a submit icon button still submits", () => {
    const instance = mount({ label: "Send", type: "submit" });
    expect(hosted(instance.element).getAttribute("type")).toBe("submit");
  });
});

import { button, tabs } from "@ui-kit/core";
import type { TabItem } from "@ui-kit/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { mount } from "../src/mount";

afterEach(() => {
  document.body.innerHTML = "";
});

const items: TabItem[] = [
  { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
  { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
  { value: "three", label: "Three" },
];

describe("mount", () => {
  it("appends the component's root to a fresh wrapper in the body", () => {
    const mounted = mount(button, { label: "Save" });

    expect(mounted.root).toBe(mounted.instance.element);
    expect(mounted.root.tagName).toBe("BUTTON");
    expect(mounted.root.textContent).toBe("Save");
    expect(document.body.contains(mounted.root)).toBe(true);
    expect(mounted.root.parentElement?.parentElement).toBe(document.body);
  });

  it("uses a caller-provided container and leaves it in place on dispose", () => {
    const container = document.createElement("section");
    document.body.append(container);

    const mounted = mount(button, { label: "Save" }, { container });
    expect(mounted.root.parentElement).toBe(container);

    mounted.dispose();
    expect(container.isConnected).toBe(true);
    expect(container.childNodes).toHaveLength(0);
  });

  it("finds an element by role and accessible name from its text", () => {
    const mounted = mount(button, { label: "Save" });
    expect(mounted.get("button", "Save")).toBe(mounted.root);
  });

  it("prefers aria-label and resolves aria-labelledby for the accessible name", () => {
    const mounted = mount(button, { label: "Save" });

    mounted.root.setAttribute("aria-label", "Close");
    expect(mounted.get("button", "Close")).toBe(mounted.root);

    const source = document.createElement("span");
    source.id = "action-name";
    source.textContent = "From label";
    document.body.append(source);
    mounted.root.removeAttribute("aria-label");
    mounted.root.setAttribute("aria-labelledby", "action-name");
    expect(mounted.get("button", "From label")).toBe(mounted.root);
  });

  it("throws with the roles and names that are present when a lookup misses", () => {
    const mounted = mount(button, { label: "Save" });
    expect(() => mounted.get("slider")).toThrow(/no element has role "slider"/u);
    expect(() => mounted.get("button", "Cancel")).toThrow(/Available: button "Save"/u);
  });

  it("updates props and settles the render before returning", () => {
    const mounted = mount(tabs, { id: "t", items });

    mounted.update({ id: "t", items, value: "two" });

    expect(mounted.get("tab", "Two").getAttribute("aria-selected")).toBe("true");
    expect(mounted.get("tab", "One").getAttribute("aria-selected")).toBe("false");
    // Every panel is mounted now (the tabs default), so the selected one is the
    // panel that is not hidden.
    expect(mounted.query('[role="tabpanel"]:not([hidden])')?.textContent).toBe("Second");
  });

  it("dispatches keydown to the focused element and returns the event", () => {
    const mounted = mount(tabs, { id: "t", items });
    mounted.get("tab", "One").focus();

    const event = mounted.press("ArrowRight");

    expect(event.defaultPrevented).toBe(true);
    expect(event.key).toBe("ArrowRight");
    expect(document.activeElement).toBe(mounted.get("tab", "Two"));

    mounted.flush();
    expect(mounted.get("tab", "Two").getAttribute("aria-selected")).toBe("true");
  });

  it("presses on a named element instead of the focused one", () => {
    const mounted = mount(tabs, { id: "t", items });

    mounted.press("ArrowRight", '[role="tab"][data-value="one"]');

    expect(document.activeElement).toBe(mounted.get("tab", "Two"));
  });

  it("clicks the root or a named element inside it", () => {
    const onPress = vi.fn();
    const mounted = mount(button, { label: "Save", onPress });

    mounted.click();
    mounted.flush();
    expect(onPress).toHaveBeenCalledTimes(1);

    mounted.click(mounted.root);
    mounted.flush();
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("clicks a descendant selected by selector", () => {
    const mounted = mount(tabs, { id: "t", items });

    mounted.click('[role="tab"][data-value="three"]');
    mounted.flush();

    expect(mounted.get("tab", "Three").getAttribute("aria-selected")).toBe("true");
  });

  it("queries descendants and reports the root markup", () => {
    const mounted = mount(tabs, { id: "t", items });

    const tabElements = mounted.queryAll('[role="tab"]');
    expect(tabElements).toHaveLength(3);
    expect(mounted.query('[role="tab"]')).toBe(tabElements[0]);
    expect(mounted.query('[role="slider"]')).toBeNull();

    const markup = mounted.html();
    expect(markup.startsWith("<div")).toBe(true);
    expect(markup).toContain('role="tablist"');
  });

  it("disposes the instance, removes the wrapper, and refuses further updates", () => {
    const mounted = mount(button, { label: "Save" });
    const root = mounted.root;

    mounted.dispose();
    expect(root.isConnected).toBe(false);
    expect(document.body.innerHTML).toBe("");

    mounted.dispose();
    expect(() => mounted.update({ label: "Again" })).toThrow(/after dispose/u);
    expect(() => mounted.press("Enter")).toThrow(/after dispose/u);
  });

  it("exposes the instance and its api", () => {
    const mounted = mount(button, { label: "Save" });
    expect(mounted.api).toBe(mounted.instance.api);
    expect(mounted.api.pending).toBe(false);
  });
});

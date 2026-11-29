// The button family on the Solid headless adapter.
//
// `button.test.tsx` covers the Button wrapper; this file covers the two wrappers
// this batch added for Solid (the icon button and the input group), which had a
// parts surface but no whole-component wrapper before.

import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { JSX } from "solid-js";
import { IconButton } from "../src/icon-button";
import { InputGroup } from "../src/input-group";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

function control(root: HTMLElement, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\` inside the container`);
  }
  return element;
}

describe("IconButton", () => {
  it("hosts the real button and puts the glyph in its content slot", () => {
    const onClick = vi.fn();
    const root = renderView(() => (
      <IconButton label="Copy" onClick={onClick}>
        <svg data-icon="glyph" />
      </IconButton>
    ));
    const button = control(root, "[data-slot=icon-button-wrapper] button");
    expect(button.getAttribute("data-slot")).toBe("button");
    expect(button.getAttribute("aria-label")).toBe("Copy");
    expect(button.querySelector("[data-slot=content] [data-icon=glyph]")).not.toBeNull();
    button.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("takes onPress as one gesture and writes the name, size and material", () => {
    const onPress = vi.fn();
    const root = renderView(() => (
      <IconButton label="Close" onPress={onPress} size="lg" variant="outline" />
    ));
    const button = control(root, "button");
    expect(button.getAttribute("aria-label")).toBe("Close");
    expect(button.getAttribute("data-size")).toBe("lg");
    expect(button.getAttribute("data-variant")).toBe("outline");
    button.click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("carries the toolbar toggle's pressed state and the form type", () => {
    const root = renderView(() => <IconButton label="Send" type="submit" active disabled />);
    const button = control(root, "button");
    expect(button.getAttribute("type")).toBe("submit");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(control(root, "[data-slot=icon-button-wrapper]").getAttribute("data-disabled")).toBe("");
  });

  it("follows a reactive prop change without recreating the button", () => {
    const [size, setSize] = createSignal<"sm" | "md" | "lg">("md");
    const root = renderView(() => <IconButton label="Zoom" size={size()} />);
    const button = control(root, "button");
    expect(button.getAttribute("data-size")).toBe("md");
    setSize("sm");
    expect(control(root, "button")).toBe(button);
    expect(button.getAttribute("data-size")).toBe("sm");
  });

  it("renders description children beside the slot", () => {
    const root = renderView(() => (
      <IconButton label="Download" children={[{ tag: "b", children: ["DL"] }]} />
    ));
    const button = control(root, "button");
    expect(button.querySelector("[data-slot=content]")?.textContent).toBe("");
    expect(button.querySelector("b")?.textContent).toBe("DL");
  });
});

describe("InputGroup", () => {
  it("is a named group that lays out the host's control in place", () => {
    const root = renderView(() => (
      <InputGroup label="Search">
        <input data-control="" />
      </InputGroup>
    ));
    const group = control(root, "[data-slot=input-group]");
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe("Search");
    const region = control(root, "[data-slot=input-group-control]");
    expect(region.getAttribute("style")).toContain("display: contents");
    expect(region.querySelector("[data-control]")).not.toBeNull();
    expect(root.querySelector("button")).toBeNull();
  });

  it("renders an addon only where the host asked for one", () => {
    const bare = renderView(() => <InputGroup />);
    expect(bare.querySelectorAll("[data-slot=input-group-addon]")).toHaveLength(0);
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";

    const full = renderView(() => <InputGroup addonStart="$" addonEnd="USD" />);
    const addons = full.querySelectorAll("[data-slot=input-group-addon]");
    expect(addons).toHaveLength(2);
    expect(addons[0]?.getAttribute("data-align")).toBe("inline-start");
    expect(addons[1]?.getAttribute("data-align")).toBe("inline-end");
  });

  it("mounts the real button and reports one press", () => {
    const onButtonClick = vi.fn();
    const root = renderView(() => (
      <InputGroup buttonLabel="Go" onButtonClick={onButtonClick} />
    ));
    const button = control(root, "[data-slot=input-group-button] button");
    expect(button.textContent).toBe("Go");
    expect(button.getAttribute("data-slot")).toBe("button");
    button.click();
    expect(onButtonClick).toHaveBeenCalledTimes(1);
  });

  it("adds and removes the button as the label changes", () => {
    const [label, setLabel] = createSignal("Go");
    const root = renderView(() => <InputGroup buttonLabel={label()} />);
    expect(root.querySelector("button")).not.toBeNull();
    setLabel("");
    expect(root.querySelector("button")).toBeNull();
    setLabel("Run");
    expect(control(root, "button").textContent).toBe("Run");
  });

  it("disables the button with the group and marks the group's state", () => {
    const onButtonClick = vi.fn();
    const root = renderView(() => (
      <InputGroup buttonLabel="Go" disabled invalid onButtonClick={onButtonClick} />
    ));
    const group = control(root, "[data-slot=input-group]");
    expect(group.hasAttribute("data-disabled")).toBe(true);
    expect(group.hasAttribute("data-invalid")).toBe(true);
    const button = control(root, "button") as HTMLButtonElement;
    expect(button.hasAttribute("disabled")).toBe(true);
    button.click();
    expect(onButtonClick).not.toHaveBeenCalled();
  });
});

// Popover opened by hover: which trigger it belongs to, and content that the
// host renders only while it is open.

import { act, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createPopoverController, Popover, PopoverContent, PopoverTrigger } from "../src/popover";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmount: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("hover"),
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function render(node: ReactNode): void {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
}

const button = (name: string): HTMLButtonElement =>
  [...document.querySelectorAll("button")].find((el) => el.textContent === name)!;
const panel = (): HTMLElement | null => document.querySelector("[data-slot=popover-content][data-open]");

function point(type: string, el: Element): void {
  const event = new MouseEvent(type, { bubbles: !/enter|leave/.test(type) });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  act(() => void el.dispatchEvent(event));
}
const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms));

function OnlyWhileOpen({ openOnHover }: { readonly openOnHover: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen} openOnHover={openOnHover} delay={50} closeDelay={50}>
      <PopoverTrigger>One</PopoverTrigger>
      {open ? <PopoverContent>Body</PopoverContent> : null}
    </Popover>
  );
}

it("opens by press when the content is rendered only while open", () => {
  render(<OnlyWhileOpen openOnHover={false} />);
  act(() => button("One").click());
  expect(panel()).not.toBeNull();
});

it("opens by hover, after its delay, when the content is rendered only while open", () => {
  render(<OnlyWhileOpen openOnHover />);
  point("pointerenter", button("One"));
  wait(49);
  expect(panel()).toBeNull();
  wait(1);
  expect(panel()).not.toBeNull();
});

it("drops the hover that left before content rendered only while open appeared", () => {
  render(<OnlyWhileOpen openOnHover />);
  point("pointerenter", button("One"));
  point("pointerleave", button("One"));
  wait(500);
  expect(panel()).toBeNull();
});

it("belongs to the trigger that was hovered", () => {
  render(
    <Popover openOnHover delay={50}>
      <PopoverTrigger>One</PopoverTrigger>
      <PopoverTrigger>Two</PopoverTrigger>
      <PopoverContent>Body</PopoverContent>
    </Popover>,
  );
  point("pointerenter", button("Two"));
  wait(50);
  expect(panel()?.getAttribute("aria-labelledby")).toBe(button("Two").id);
  expect(button("Two").getAttribute("aria-expanded")).toBe("true");
  expect(button("One").getAttribute("aria-expanded")).toBe("false");
  point("pointerenter", button("One"));
  expect(button("One").getAttribute("aria-expanded")).toBe("true");
});

it("belongs to the trigger that was pressed, and a hover elsewhere leaves it there", () => {
  render(
    <Popover openOnHover delay={50}>
      <PopoverTrigger>One</PopoverTrigger>
      <PopoverTrigger>Two</PopoverTrigger>
      <PopoverContent>Body</PopoverContent>
    </Popover>,
  );
  act(() => button("Two").click());
  point("pointerenter", button("One"));
  wait(500);
  expect(button("Two").getAttribute("aria-expanded")).toBe("true");
  expect(button("One").getAttribute("aria-expanded")).toBe("false");
});

it("opens on the hover of a trigger connected through a controller, with its payload", () => {
  const controller = createPopoverController<string>();
  render(
    <>
      <PopoverTrigger controller={controller} payload="first">One</PopoverTrigger>
      <PopoverTrigger controller={controller} payload="second">Two</PopoverTrigger>
      <Popover controller={controller} openOnHover delay={50}>
        <PopoverContent<string>>{({ payload }) => <p>{payload}</p>}</PopoverContent>
      </Popover>
    </>,
  );
  point("pointerenter", button("Two"));
  wait(50);
  expect(panel()?.textContent).toBe("second");
  // The press that follows the hover keeps the panel open.
  act(() => button("Two").click());
  expect(panel()?.textContent).toBe("second");
});

it("stays open when the pointer comes back to the panel before the close delay ends", () => {
  render(
    <Popover openOnHover delay={0} closeDelay={100}>
      <PopoverTrigger>One</PopoverTrigger>
      <PopoverContent>Body</PopoverContent>
    </Popover>,
  );
  point("pointerenter", button("One"));
  wait(0);
  const el = panel()!;
  point("pointerover", el);
  point("pointerout", el);
  wait(50);
  point("pointerover", el);
  wait(500);
  expect(panel()).not.toBeNull();
  point("pointerout", el);
  wait(100);
  expect(panel()).toBeNull();
});

it("treats an open by code as its own after a hover that left too soon", () => {
  const controller = createPopoverController();
  render(
    <Popover controller={controller} openOnHover delay={50} closeDelay={50}>
      <PopoverTrigger>One</PopoverTrigger>
      <PopoverContent>Body</PopoverContent>
    </Popover>,
  );
  point("pointerenter", button("One"));
  point("pointerleave", button("One"));
  act(() => void controller.open());
  point("pointerover", panel()!);
  point("pointerout", panel()!);
  wait(500);
  expect(panel()).not.toBeNull();
});

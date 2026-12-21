// Consumer event handlers and an ARIA-compatible role on a popover or dialog
// panel reach the panel element, so a host does not wrap the panel in a div.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { Dialog, DialogContent } from "../src/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "../src/popover";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.replaceChildren();
});

function mount(node: React.ReactElement): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  unmount = () => act(() => root.unmount());
  act(() => root.render(node));
  return container;
}

it("popover panel keeps the consumer's keydown handler and role", () => {
  const onKeyDown = vi.fn();
  mount(
    <Popover open>
      <PopoverTrigger>Open</PopoverTrigger>
      <PopoverContent label="Actions" role="menu" onKeyDown={onKeyDown}>
        <button>Item</button>
      </PopoverContent>
    </Popover>,
  );
  const panel = document.querySelector<HTMLElement>('[data-slot="popover-content"]');
  expect(panel).not.toBeNull();
  expect(panel!.getAttribute("role")).toBe("menu");
  panel!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  expect(onKeyDown).toHaveBeenCalledTimes(1);
});

it("popover panel keeps the consumer's pointerdown handler", () => {
  const onPointerDown = vi.fn();
  mount(
    <Popover open>
      <PopoverTrigger>Open</PopoverTrigger>
      <PopoverContent label="Tools" onPointerDown={onPointerDown}>
        <button>Item</button>
      </PopoverContent>
    </Popover>,
  );
  const panel = document.querySelector<HTMLElement>('[data-slot="popover-content"]');
  panel!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(onPointerDown).toHaveBeenCalledTimes(1);
});

it("dialog panel keeps the consumer's keydown handler and an alertdialog role", () => {
  const onKeyDown = vi.fn();
  mount(
    <Dialog open>
      <DialogContent label="Discard" role="alertdialog" onKeyDown={onKeyDown}>
        <button>Keep</button>
      </DialogContent>
    </Dialog>,
  );
  const panel = document.querySelector<HTMLElement>('[role="alertdialog"]');
  expect(panel).not.toBeNull();
  panel!.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
  expect(onKeyDown).toHaveBeenCalledTimes(1);
});

it("dialog panel calls the host's onSubmit before closing on a method=dialog form", () => {
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  mount(
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent label="Confirm" onSubmit={onSubmit}>
        <form method="dialog">
          <button value="ok">OK</button>
        </form>
      </DialogContent>
    </Dialog>,
  );
  const form = document.querySelector<HTMLFormElement>("form[method=dialog]");
  act(() => {
    form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onOpenChange).toHaveBeenCalled();
});

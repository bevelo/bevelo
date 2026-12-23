// Where focus goes when a panel that is mounted only while open opens.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vite-plus/test";
import { Popover, PopoverContent, PopoverTrigger } from "../src/popover";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.replaceChildren();
});

function render(node: ReactNode): void {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
}

const popover = (defaultOpen: boolean): ReactNode => (
  <Popover defaultOpen={defaultOpen}>
    <PopoverTrigger>Open</PopoverTrigger>
    <PopoverContent keepMounted={false}>
      <button id="first">First</button>
    </PopoverContent>
  </Popover>
);
const press = (): void => act(() => document.querySelector("button")!.click());

it("moves focus into a non-modal panel each time it opens", () => {
  render(popover(false));
  press();
  expect(document.activeElement?.id).toBe("first");
  press();
  press();
  expect(document.activeElement?.id).toBe("first");
});

it("leaves focus alone when the panel is open from the start", () => {
  render(popover(true));
  expect(document.activeElement).toBe(document.body);
});

it("stays open when a field inside a nested panel takes focus as it mounts", async () => {
  const changes: [boolean, string | undefined][] = [];
  render(
    <Popover onOpenChange={(open, details) => changes.push([open, details?.reason])}>
      <PopoverTrigger><button id="outer">Outer</button></PopoverTrigger>
      <PopoverContent keepMounted={false}>
        <Popover>
          <PopoverTrigger><button id="inner">Inner</button></PopoverTrigger>
          <PopoverContent keepMounted={false}>
            <input id="field" autoFocus />
          </PopoverContent>
        </Popover>
      </PopoverContent>
    </Popover>,
  );
  act(() => document.getElementById("outer")!.click());
  await act(async () => document.getElementById("inner")!.click());

  expect(document.activeElement?.id).toBe("field");
  expect(changes).toEqual([[true, "trigger-press"]]);
});

it("reports focus leaving as the reason it closes", async () => {
  const changes: [boolean, string | undefined][] = [];
  render(
    <>
      <Popover onOpenChange={(open, details) => changes.push([open, details?.reason])}>
        <PopoverTrigger><button id="outer">Outer</button></PopoverTrigger>
        <PopoverContent keepMounted={false}><button>Inside</button></PopoverContent>
      </Popover>
      <button id="elsewhere">Elsewhere</button>
    </>,
  );
  act(() => document.getElementById("outer")!.click());
  await act(async () => document.getElementById("elsewhere")!.focus());

  expect(changes).toEqual([[true, "trigger-press"], [false, "focus-out"]]);
});

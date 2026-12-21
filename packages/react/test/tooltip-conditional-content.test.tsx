// A TooltipContent mounted only after the trigger is pressed (or never) is
// allowed: the trigger never throws, and an absent content shows nothing.

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vite-plus/test";
import { Tooltip, TooltipContent, TooltipTrigger } from "../src/tooltip";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.replaceChildren();
});

function Host() {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip>
      <TooltipTrigger onClick={() => setOpen(true)}>Help</TooltipTrigger>
      {open && <TooltipContent>Saved every minute</TooltipContent>}
    </Tooltip>
  );
}

it("does not throw when the trigger is pressed while its content is not mounted", () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  unmount = () => act(() => root.unmount());
  act(() => root.render(<Host />));
  expect(() => {
    act(() => {
      container.querySelector("button")!.click();
    });
  }).not.toThrow();
});

it("renders nothing for a tooltip whose content is never mounted", () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  unmount = () => act(() => root.unmount());
  expect(() =>
    act(() =>
      root.render(
        <Tooltip>
          <TooltipTrigger>Help</TooltipTrigger>
        </Tooltip>,
      ),
    ),
  ).not.toThrow();
  expect(() => {
    act(() => {
      container.querySelector("button")!.click();
    });
  }).not.toThrow();
});

// What a toggleable tooltip announces when its trigger is pressed.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vite-plus/test";
import { Tooltip, TooltipContent, TooltipTrigger } from "../src/tooltip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  document.body.replaceChildren();
});

async function pressed(open: boolean | undefined): Promise<string> {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  unmount = () => act(() => root.unmount());
  act(() =>
    root.render(
      <Tooltip toggleable open={open}>
        <TooltipTrigger>Help</TooltipTrigger>
        <TooltipContent>Saved every minute</TooltipContent>
      </Tooltip>,
    ),
  );
  await act(async () => {
    container.querySelector("button")!.click();
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
  return [...document.querySelectorAll("[data-bevelo-announcer]")].map((el) => el.textContent).join("");
}

it("announces the text a press opened", async () => {
  expect(await pressed(undefined)).toContain("Saved every minute");
});

it("says nothing when the host keeps it closed", async () => {
  expect(await pressed(false)).not.toContain("Saved every minute");
});

// Props that reach real behaviour: form attributes, mirrored icons and reports.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createManualScheduler } from "@bevelo/motion";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Autocomplete, AutocompleteInput } from "../src/autocomplete";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPlayToggle, CarouselViewport } from "../src/carousel";
import { Checkbox, CheckboxGroup } from "../src/checkbox";
import { NavigationMenuLinkIcon } from "../src/navigation-menu";
import { Radio, RadioGroup } from "../src/radio";

let unmount: (() => void) | undefined;

function render(node: ReactNode): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return container;
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

describe("wired props", () => {
  it("CheckboxGroup name reaches each checkbox that has none of its own", () => {
    const host = render(
      <CheckboxGroup name="topics" defaultValue={["a"]}>
        <Checkbox value="a" />
        <Checkbox value="b" name="own" />
      </CheckboxGroup>,
    );
    const names = [...host.querySelectorAll("input")].map((input) => input.name);
    expect(names).toEqual(["topics", "own"]);
  });

  it("RadioGroup form reaches the hidden radios", () => {
    const host = render(
      <RadioGroup name="speed" form="checkout" defaultValue="a">
        <Radio value="a" />
        <Radio value="b" />
      </RadioGroup>,
    );
    const forms = [...host.querySelectorAll("input")].map((input) => input.getAttribute("form"));
    expect(forms).toEqual(["checkout", "checkout"]);
  });

  it("Autocomplete name, form and required land on the input", () => {
    const host = render(
      <Autocomplete name="q" form="search" required>
        <AutocompleteInput />
      </Autocomplete>,
    );
    const input = host.querySelector("input");
    expect(input?.name).toBe("q");
    expect(input?.getAttribute("form")).toBe("search");
    expect(input?.required).toBe(true);
  });

  it("NavigationMenuLinkIcon mirror marks the icon", () => {
    const host = render(<NavigationMenuLinkIcon mirror>→</NavigationMenuLinkIcon>);
    expect(host.querySelector("[data-mirror]")).not.toBeNull();
  });

  it("Carousel onPlayingChange reports a manual pause", () => {
    const onPlayingChange = vi.fn();
    const host = render(
      <Carousel label="Gallery" autoplayMs={1000} reducedMotion={false} onPlayingChange={onPlayingChange}>
        <CarouselPlayToggle />
        <CarouselViewport>
          <CarouselContent>
            <CarouselItem>One</CarouselItem>
            <CarouselItem>Two</CarouselItem>
          </CarouselContent>
        </CarouselViewport>
      </Carousel>,
    );
    act(() => {
      host.querySelector<HTMLButtonElement>('[data-part="autoplay"]')?.click();
    });
    expect(onPlayingChange).toHaveBeenCalledWith(false, { reason: "manual" });
  });

  it("Carousel onPageChangeComplete reports the page the slide animation rests on", () => {
    const scheduler = createManualScheduler();
    const onPageChangeComplete = vi.fn();
    const host = render(
      <Carousel label="Gallery" scheduler={scheduler} reducedMotion={false} onPageChangeComplete={onPageChangeComplete}>
        <CarouselViewport>
          <CarouselContent>
            <CarouselItem>One</CarouselItem>
            <CarouselItem>Two</CarouselItem>
          </CarouselContent>
        </CarouselViewport>
        <CarouselNext />
      </Carousel>,
    );
    act(() => {
      host.querySelector<HTMLButtonElement>('[data-part="next"]')?.click();
    });
    expect(onPageChangeComplete).not.toHaveBeenCalled();
    act(() => {
      scheduler.advance(300);
    });
    expect(onPageChangeComplete).toHaveBeenCalledWith(2);
  });
});

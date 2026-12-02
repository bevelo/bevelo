// Compound parts wrapped in a host's own component still reach their root.

import { act } from "react";
import type { ComponentProps, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger } from "../src/accordion";
import { Autocomplete, AutocompleteContent, AutocompleteInput, AutocompleteItem, AutocompleteList } from "../src/autocomplete";
import { Checkbox, CheckboxIndicator } from "../src/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../src/collapsible";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from "../src/combobox";
import { Command, CommandInput, CommandItem, CommandList } from "../src/command";
import { Listbox, ListboxItem } from "../src/listbox";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "../src/navigation-menu";
import { Radio, RadioGroup, RadioIndicator } from "../src/radio";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../src/select";

let unmount: (() => void) | undefined;

function render(node: ReactNode): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return container;
}

function click(element: Element | null | undefined): void {
  expect(element).toBeTruthy();
  act(() => {
    element?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

describe("compound parts inside a host component", () => {
  it("Collapsible: wrapped parts open and close the panel", () => {
    function MyTrigger(props: ComponentProps<typeof CollapsibleTrigger>) {
      return <CollapsibleTrigger {...props} />;
    }
    function MyPanel() {
      return <CollapsiblePanel>Body</CollapsiblePanel>;
    }
    const host = render(
      <Collapsible>
        <MyTrigger>More</MyTrigger>
        <MyPanel />
      </Collapsible>,
    );
    const trigger = host.querySelector("button");
    expect(trigger?.getAttribute("aria-expanded")).toBe("false");
    click(trigger);
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(host.textContent).toContain("Body");
  });

  it("Checkbox: a wrapped indicator replaces the default mark", () => {
    function MyIndicator(props: ComponentProps<typeof CheckboxIndicator>) {
      return <CheckboxIndicator {...props} />;
    }
    const host = render(
      <Checkbox defaultChecked>
        <MyIndicator data-testid="mine">v</MyIndicator>
      </Checkbox>,
    );
    const marks = host.querySelectorAll('[data-slot="checkbox-indicator"]');
    expect(marks).toHaveLength(1);
    expect(marks[0]?.getAttribute("data-testid")).toBe("mine");
  });

  it("RadioGroup: a wrapped indicator replaces the default mark", () => {
    function MyIndicator() {
      return <RadioIndicator data-testid="mine" />;
    }
    const host = render(
      <RadioGroup defaultValue="a">
        <Radio value="a">
          <MyIndicator />
        </Radio>
      </RadioGroup>,
    );
    const radio = host.querySelector('[role="radio"]');
    const marks = radio?.querySelectorAll('[data-part="indicator"]') ?? [];
    expect(marks).toHaveLength(1);
    expect(marks[0]?.getAttribute("data-testid")).toBe("mine");
  });

  it("Accordion: a wrapped item opens from its trigger", () => {
    function MyItem({ value, label }: { value: string; label: string }) {
      return (
        <AccordionItem value={value}>
          <AccordionHeader>
            <AccordionTrigger>{label}</AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel>{label} body</AccordionPanel>
        </AccordionItem>
      );
    }
    const host = render(
      <Accordion>
        <MyItem value="one" label="One" />
        <MyItem value="two" label="Two" />
      </Accordion>,
    );
    const triggers = host.querySelectorAll("button");
    expect(triggers).toHaveLength(2);
    click(triggers[1]);
    expect(triggers[1]?.getAttribute("aria-expanded")).toBe("true");
    expect(triggers[0]?.getAttribute("aria-expanded")).toBe("false");
    expect(host.textContent).toContain("Two body");
  });

  it("Listbox: wrapped items are options and select on a click", () => {
    function MyItem(props: { value: string; children: ReactNode }) {
      return <ListboxItem {...props} />;
    }
    const onValueChange = vi.fn();
    const host = render(
      <Listbox label="Fruit" onValueChange={onValueChange}>
        <MyItem value="apple">Apple</MyItem>
        <MyItem value="pear">Pear</MyItem>
      </Listbox>,
    );
    const options = host.querySelectorAll('[role="option"]');
    expect(options).toHaveLength(2);
    click(options[1]);
    expect(onValueChange).toHaveBeenCalled();
    expect(onValueChange.mock.calls.at(-1)?.[0]).toBe("pear");
  });

  it("Select: a wrapped item is an option", () => {
    function MyItem(props: { value: string; children: ReactNode }) {
      return <SelectItem {...props} />;
    }
    const host = render(
      <Select defaultOpen defaultValue="pear">
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <MyItem value="apple">Apple</MyItem>
          <MyItem value="pear">Pear</MyItem>
        </SelectContent>
      </Select>,
    );
    const options = document.body.querySelectorAll('[role="option"]');
    expect(options).toHaveLength(2);
    expect(host.textContent).toContain("Pear");
  });

  it("NavigationMenu: a wrapped viewport is the only viewport", () => {
    function MyViewport() {
      return <NavigationMenuViewport data-testid="mine" />;
    }
    const host = render(
      <NavigationMenu>
        <NavigationMenuList>
          <NavigationMenuItem value="docs">
            <NavigationMenuTrigger>Docs</NavigationMenuTrigger>
            <NavigationMenuContent>Guides</NavigationMenuContent>
          </NavigationMenuItem>
        </NavigationMenuList>
        <MyViewport />
      </NavigationMenu>,
    );
    const viewports = host.querySelectorAll('[data-part="viewport"]');
    expect(viewports).toHaveLength(1);
    expect(viewports[0]?.getAttribute("data-testid")).toBe("mine");
  });

  it("Combobox: wrapped parts select the compound composition", () => {
    function MyField() {
      return (
        <>
          <ComboboxInput placeholder="Search" />
          <ComboboxContent>
            <ComboboxList>
              <ComboboxItem value="a">A</ComboboxItem>
            </ComboboxList>
          </ComboboxContent>
        </>
      );
    }
    const host = render(
      <Combobox>
        <MyField />
      </Combobox>,
    );
    const inputs = host.querySelectorAll("input");
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.placeholder).toBe("Search");
  });

  it("Autocomplete: wrapped parts select the compound composition", () => {
    function MyField() {
      return (
        <>
          <AutocompleteInput placeholder="Search" />
          <AutocompleteContent>
            <AutocompleteList>
              <AutocompleteItem value="a">A</AutocompleteItem>
            </AutocompleteList>
          </AutocompleteContent>
        </>
      );
    }
    const host = render(
      <Autocomplete>
        <MyField />
      </Autocomplete>,
    );
    const inputs = host.querySelectorAll("input");
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.placeholder).toBe("Search");
  });

  it("Command: wrapped parts select the inline composition", () => {
    function MyPalette() {
      return (
        <>
          <CommandInput placeholder="Run" />
          <CommandList>
            <CommandItem value="a">A</CommandItem>
          </CommandList>
        </>
      );
    }
    const host = render(
      <Command>
        <MyPalette />
      </Command>,
    );
    const inputs = host.querySelectorAll("input");
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.placeholder).toBe("Run");
  });
});

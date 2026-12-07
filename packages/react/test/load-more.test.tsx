// A list that asks its host for the next page, driven by the keyboard.

import { act, createRef, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "../src/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger } from "../src/select";

let unmount: (() => void) | undefined;

async function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  unmount = () => act(() => root.unmount());
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const input = () => document.querySelector("input")!;
const press = (key: string) =>
  act(async () => {
    input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

it("asks again for each page of rows written as children", async () => {
  const load = vi.fn();
  function Paged() {
    const [count, setCount] = useState(2);
    return (
      <Combobox
        onLoadMore={async () => {
          load();
          await Promise.resolve();
          setCount((n) => n + 2);
        }}
      >
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList>
            {Array.from({ length: count }, (_, i) => (
              <ComboboxItem key={i} value={`v${i}`}>{`Row ${i}`}</ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  }
  await render(<Paged />);
  for (let i = 0; i < 6; i += 1) await press("ArrowDown");
  expect(load).toHaveBeenCalledTimes(3);
  expect(document.querySelectorAll('[role="option"]')).toHaveLength(8);
});

it("does not repeat an end that gave no rows until the list opens again", async () => {
  const load = vi.fn(async () => {});
  // The items are new on every render, as a host that maps them inline gives them.
  function Ended() {
    return (
      <Combobox items={["a", "b"].map((value) => ({ value, label: value }))} onLoadMore={load}>
        <ComboboxInput />
        <ComboboxContent>
          <ComboboxList />
        </ComboboxContent>
      </Combobox>
    );
  }
  await render(<Ended />);
  for (let i = 0; i < 2; i += 1) await press("ArrowDown");
  expect(load).toHaveBeenCalledTimes(1);
  await press("ArrowUp");
  await press("ArrowDown");
  expect(load).toHaveBeenCalledTimes(1);
  await press("Escape");
  for (let i = 0; i < 2; i += 1) await press("ArrowDown");
  expect(load).toHaveBeenCalledTimes(2);
});

it("announces no removal for a chip the host kept", async () => {
  const removed = vi.fn((label: string) => `${label} removed`);
  await render(
    <Combobox multiple defaultValue={["a"]} getRemovedLabel={removed} onChange={(_value, details) => details.cancel()}>
      <ComboboxChips>
        <ComboboxChip value="a">
          a<ComboboxChipRemove>x</ComboboxChipRemove>
        </ComboboxChip>
        <ComboboxInput />
      </ComboboxChips>
    </Combobox>,
  );
  await act(async () => document.querySelector<HTMLElement>("button")!.click());
  expect(removed).not.toHaveBeenCalled();
});

it("gives SelectContent's ref its element", async () => {
  const ref = createRef<HTMLDivElement>();
  const props = { ref } as object;
  await render(
    <Select defaultOpen>
      <SelectTrigger>Pick</SelectTrigger>
      <SelectContent {...props}>
        <SelectItem value="a">A</SelectItem>
      </SelectContent>
    </Select>,
  );
  expect(ref.current?.querySelector('[role="option"]')).not.toBeNull();
});

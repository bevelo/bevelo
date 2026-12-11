// useCellOperations in a real React tree: the hook owns core binding lifecycle
// while capability callbacks remain host-owned and read latest after commits.

import { StrictMode, act, useRef } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useCellOperations } from "../src/cell-operations";
import type { UseCellOperationsBinding, UseCellOperationsOptions } from "../src/cell-operations";

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let handle: UseCellOperationsBinding | undefined;

function key(target: Element, keyName: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

interface GridProps {
  readonly rows?: number;
  readonly columns?: number;
  readonly scopeKey?: string;
  readonly clipboard?: UseCellOperationsOptions["clipboard"];
  readonly commitDelete?: (cells: string) => void;
}

function Grid({ rows = 3, columns = 3, scopeKey = "scope", clipboard, commitDelete }: GridProps): JSX.Element {
  const scope = useRef<HTMLDivElement | null>(null);
  const operations = useCellOperations({
    scope: () => scope.current,
    rows: () => rows,
    columns: () => columns,
    selection: {
      active: () => ({ row: 1, column: 1 }),
      range: () => undefined,
      pointerAnchor: () => undefined,
    },
    ...(clipboard === undefined ? {} : { clipboard }),
    deletion: {
      commit: ({ cells }) => commitDelete?.(cells.map((cell) => `${cell.row}:${cell.column}`).join(",")),
    },
  });
  handle = operations;
  return (
    <div key={scopeKey}>
      <div ref={scope}>
        {Array.from({ length: rows * columns }, (_, index) => {
          const row = Math.floor(index / columns);
          const column = index % columns;
          return <div key={`${row}:${column}`} data-row={row} data-col={column} />;
        })}
      </div>
    </div>
  );
}

function render(element: JSX.Element): void {
  act(() => root?.render(<StrictMode>{element}</StrictMode>));
}

function mount(element: JSX.Element): HTMLElement {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  render(element);
  return container.querySelector("div > div") as HTMLElement;
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  handle = undefined;
  container = undefined;
  document.body.replaceChildren();
});

describe("useCellOperations", () => {
  it("binds deletion input after React commits the scope", () => {
    const commits: string[] = [];
    const scope = mount(<Grid commitDelete={(cells) => commits.push(cells)} />);
    const target = scope.querySelector("[data-row='1'][data-col='1']");
    if (target === null) throw new Error("missing cell");

    const event = key(target, "Delete");

    expect(event.defaultPrevented).toBe(true);
    expect(commits).toEqual(["1:1"]);
  });

  it("reads the latest deletion callback without duplicating commits", () => {
    const first: string[] = [];
    const second: string[] = [];
    const scope = mount(<Grid commitDelete={(cells) => first.push(cells)} />);
    render(<Grid commitDelete={(cells) => second.push(cells)} />);
    const target = scope.querySelector("[data-row='1'][data-col='1']");
    if (target === null) throw new Error("missing cell");

    key(target, "Delete");

    expect(first).toEqual([]);
    expect(second).toEqual(["1:1"]);
  });

  it("rebinds when a capability appears", () => {
    const scope = mount(<Grid />);
    const target = scope.querySelector("[data-row='1'][data-col='1']");
    if (target === null) throw new Error("missing cell");
    expect(handle?.copyEvent({
      target,
      clipboardData: { setData: () => undefined, getData: () => "" },
      preventDefault: () => undefined,
    })).toBe(false);

    const store = new Map<string, string>();
    render(<Grid clipboard={{
      read: (row, column) => `${row}:${column}`,
    }} />);
    expect(handle?.copyEvent({
      target,
      clipboardData: {
        setData: (format, value) => void store.set(format, value),
        getData: (format) => store.get(format) ?? "",
      },
      preventDefault: () => undefined,
    })).toBe(true);
    expect(store.get("text/plain")).toBe("1:1");
  });

  it("rebinds when clipboard write capability appears", () => {
    const scope = mount(<Grid clipboard={{ read: () => "read" }} />);
    const target = scope.querySelector("[data-row='1'][data-col='1']");
    if (target === null) throw new Error("missing cell");
    const emptyEvent = {
      target,
      clipboardData: { setData: () => undefined, getData: () => "x" },
      preventDefault: () => undefined,
    };
    expect(handle?.pasteEvent(emptyEvent)).toBe(false);

    const writes: string[] = [];
    render(<Grid clipboard={{
      read: () => "read",
      write: (row, column, text) => writes.push(`${row}:${column}=${text}`),
    }} />);
    expect(handle?.pasteEvent(emptyEvent)).toBe(true);
    expect(writes).toEqual(["1:1=x"]);
  });

  it("moves ownership to a replaced scope element and stops on unmount", () => {
    const commits: string[] = [];
    const first = mount(<Grid scopeKey="first" commitDelete={(cells) => commits.push(cells)} />);
    render(<Grid scopeKey="second" commitDelete={(cells) => commits.push(cells)} />);
    const second = container?.querySelector("div > div") as HTMLElement;
    const firstTarget = first.querySelector("[data-row='1'][data-col='1']");
    const secondTarget = second.querySelector("[data-row='1'][data-col='1']");
    if (firstTarget === null || secondTarget === null) throw new Error("missing cell");

    expect(key(firstTarget, "Delete").defaultPrevented).toBe(false);
    expect(key(secondTarget, "Delete").defaultPrevented).toBe(true);

    act(() => root?.unmount());
    root = undefined;
    expect(key(secondTarget, "Delete").defaultPrevented).toBe(false);
    expect(commits).toEqual(["1:1"]);
  });

  it("keeps imperative methods stable across renders and supports SSR", () => {
    mount(<Grid />);
    const before = handle?.deleteEvent;
    render(<Grid rows={4} />);

    expect(handle?.deleteEvent).toBe(before);
    expect(renderToString(<Grid />)).toContain('data-row="2"');
  });
});

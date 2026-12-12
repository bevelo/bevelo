// useCellSelection in a real React tree: the hook owns binding lifecycle,
// translates selection changes into renderable state, and syncs newly committed
// cells without the host calling sync().

import { StrictMode, act, useRef } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useCellSelection, useCellSelectionActive, useCellSelectionRange } from "../src/cell-selection";
import type { UseCellSelectionBinding, UseCellSelectionOptions } from "../src/cell-selection";
import type { CellAddress, CellRange } from "../src/cell-selection";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 0;
      this.pointerType = init.pointerType ?? "mouse";
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let handle: UseCellSelectionBinding | undefined;
let activeProbe: CellAddress | undefined;
let rangeProbe: CellRange | undefined;
let activeProbeRenders = 0;
let rangeProbeRenders = 0;

function ActiveProbe({ selection }: { readonly selection: UseCellSelectionBinding }): JSX.Element | null {
  activeProbeRenders += 1;
  activeProbe = useCellSelectionActive(selection);
  return null;
}

function RangeProbe({ selection }: { readonly selection: UseCellSelectionBinding }): JSX.Element | null {
  rangeProbeRenders += 1;
  rangeProbe = useCellSelectionRange(selection);
  return null;
}

function cell(scope: Element, row: number, column: number): HTMLElement {
  return scope.querySelector(`[data-row="${row}"][data-col="${column}"]`) as HTMLElement;
}

function key(target: Element, keyName: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function pointer(target: Element | Document, type: string): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    button: 0,
  }));
}

interface GridProps {
  readonly rows?: number;
  readonly columns?: number;
  readonly scopeKey?: string;
  readonly options?: Partial<UseCellSelectionOptions>;
}

function Grid({ rows = 3, columns = 3, scopeKey = "scope", options = {} }: GridProps): JSX.Element {
  const scope = useRef<HTMLDivElement | null>(null);
  const selection = useCellSelection({
    scope: () => scope.current,
    rows: () => rows,
    columns: () => columns,
    ...options,
  });
  handle = selection;
  return (
    <>
      <div key={scopeKey} ref={scope}>
        {Array.from({ length: rows * columns }, (_, index) => {
          const row = Math.floor(index / columns);
          const column = index % columns;
          return <div key={`${row}:${column}`} data-row={row} data-col={column} />;
        })}
      </div>
      <ActiveProbe selection={selection} />
      <RangeProbe selection={selection} />
    </>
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
  return container.firstElementChild as HTMLElement;
}

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  handle = undefined;
  activeProbe = undefined;
  rangeProbe = undefined;
  activeProbeRenders = 0;
  rangeProbeRenders = 0;
  container = undefined;
  document.body.replaceChildren();
});

describe("useCellSelection", () => {
  it("owns initial selection attributes", () => {
    const scope = mount(<Grid />);

    expect(cell(scope, 0, 0).tabIndex).toBe(0);
    expect(cell(scope, 1, 1).tabIndex).toBe(-1);
    expect(cell(scope, 0, 0).getAttribute("aria-selected")).toBe("false");
    expect(activeProbe).toBeUndefined();
  });

  it("translates pointer selection into reactive and imperative facts", () => {
    const scope = mount(<Grid />);

    act(() => {
      pointer(cell(scope, 1, 1), "pointerdown");
      pointer(document, "pointerup");
    });

    expect(activeProbe).toEqual({ row: 1, column: 1 });
    expect(rangeProbe).toEqual({
      anchor: { row: 1, column: 1 },
      end: { row: 1, column: 1 },
    });
    expect(handle?.active()).toEqual({ row: 1, column: 1 });
    expect(cell(scope, 1, 1).getAttribute("aria-selected")).toBe("true");
  });

  it("rerenders only the probe whose selected fact changes", () => {
    mount(<Grid />);
    act(() => {
      handle?.activate(0, 0);
    });
    const activeBefore = activeProbeRenders;
    const rangeBefore = rangeProbeRenders;

    act(() => {
      handle?.select({
        anchor: { row: 0, column: 0 },
        end: { row: 1, column: 1 },
      });
    });
    expect(activeProbeRenders).toBe(activeBefore);
    expect(rangeProbeRenders).toBeGreaterThan(rangeBefore);
    expect(activeProbe).toEqual({ row: 0, column: 0 });
    expect(rangeProbe).toEqual({
      anchor: { row: 0, column: 0 },
      end: { row: 1, column: 1 },
    });

    const activeAfterRange = activeProbeRenders;
    const rangeAfterRange = rangeProbeRenders;
    act(() => {
      handle?.activate(1, 1);
    });
    expect(activeProbeRenders).toBeGreaterThan(activeAfterRange);
    expect(rangeProbeRenders).toBeGreaterThan(rangeAfterRange);
  });

  it("reads the latest row count without rebinding for callback identity", () => {
    const scope = mount(<Grid rows={1} columns={3} />);
    act(() => {
      handle?.activate(0, 0, { focus: true });
    });
    const before = handle?.activate;

    render(<Grid rows={3} columns={3} />);
    expect(handle?.active()).toEqual({ row: 0, column: 0 });
    const event = key(cell(scope, 0, 0), "ArrowDown");

    expect(event.defaultPrevented).toBe(true);
    expect(handle?.active()).toEqual({ row: 1, column: 0 });
    expect(handle?.activate).toBe(before);
  });

  it("syncs selection attributes onto cells React commits after the binding", () => {
    const scope = mount(<Grid rows={1} columns={2} />);

    render(<Grid rows={2} columns={2} />);

    expect(cell(scope, 1, 0).getAttribute("aria-selected")).toBe("false");
    expect(cell(scope, 1, 0).tabIndex).toBe(-1);
    expect(cell(scope, 0, 0).tabIndex).toBe(0);
  });

  it("moves ownership to a replaced scope element", () => {
    const first = mount(<Grid scopeKey="first" />);
    act(() => {
      handle?.activate(1, 1, { focus: true });
    });

    render(<Grid scopeKey="second" />);
    const second = container?.firstElementChild as HTMLElement;

    expect(second).not.toBe(first);
    expect(handle?.active()).toBeUndefined();
    expect(cell(second, 0, 0).tabIndex).toBe(0);
    const oldEvent = key(cell(first, 1, 1), "ArrowDown");
    expect(oldEvent.defaultPrevented).toBe(false);
  });

  it("applies one selection change after StrictMode remounting", () => {
    const changes: string[] = [];
    const scope = mount(<Grid options={{ change: () => changes.push("change") }} />);
    act(() => {
      handle?.activate(0, 0, { focus: true });
    });
    changes.length = 0;

    key(cell(scope, 0, 0), "ArrowDown");

    expect(changes).toHaveLength(1);
  });

  it("passes focusTarget through to the core binding", () => {
    const scope = mount(<Grid options={{
      focusTarget: (_cell, element) => element.querySelector("button"),
    }} />);
    const button = document.createElement("button");
    button.type = "button";
    cell(scope, 0, 0).append(button);

    act(() => {
      handle?.activate(0, 0, { focus: true });
    });

    expect(document.activeElement).toBe(button);
  });

  it("retains the active representation until activation changes or unmount", () => {
    const retained: string[] = [];
    const released: string[] = [];
    mount(<Grid options={{
      retainActive: (active) => {
        const id = String(active.row) + ":" + String(active.column);
        retained.push(id);
        return () => released.push(id);
      },
    }} />);

    act(() => {
      handle?.activate(0, 1);
      expect(retained).toEqual(["0:1"]);
    });
    expect(released).toEqual([]);

    act(() => {
      handle?.select({
        anchor: { row: 0, column: 1 },
        end: { row: 1, column: 1 },
      });
      expect(retained).toEqual(["0:1"]);
    });
    expect(released).toEqual([]);

    act(() => {
      handle?.activate(1, 1);
      expect(retained).toEqual(["0:1", "1:1"]);
      expect(released).toEqual(["0:1"]);
    });

    act(() => root?.unmount());
    root = undefined;
    expect(released).toEqual(["0:1", "1:1"]);
  });

  it("starts retention when the callback appears for an existing active cell", () => {
    const retained: string[] = [];
    mount(<Grid />);
    act(() => {
      handle?.activate(0, 1);
    });
    expect(retained).toEqual([]);

    render(<Grid options={{
      retainActive: (active) => {
        retained.push(String(active.row) + ":" + String(active.column));
      },
    }} />);

    expect(retained).toEqual(["0:1"]);
  });

  it("renders on the server without reading the scope", () => {
    const html = renderToString(<Grid rows={2} columns={2} />);

    expect(html).toContain('data-row="1"');
    expect(html).not.toContain("aria-selected");
  });

  it("stops owning keyboard input when React unmounts it", () => {
    const scope = mount(<Grid />);
    act(() => {
      handle?.activate(1, 1, { focus: true });
    });

    act(() => root?.unmount());
    root = undefined;

    const event = key(cell(scope, 1, 1), "ArrowDown");
    expect(event.defaultPrevented).toBe(false);
  });
});

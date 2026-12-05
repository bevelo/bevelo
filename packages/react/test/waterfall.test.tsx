// The waterfall on the headless path: the primitive owns the placement maths and
// the scroll report, React owns the elements. These tests pin the markup, the
// positional children mapping and the visible-set callback.

import { act, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Child } from "@bevelo/core";
import {
  Waterfall,
  WaterfallRow,
  createWaterfallController,
  visibleWaterfallRows,
  type WaterfallData,
} from "../src/waterfall";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ITEMS = [
  { id: "a", height: 100 },
  { id: "b", height: 50 },
  { id: "c", height: 30 },
  { id: "d", height: 20 },
] as const;

let container: HTMLDivElement | undefined;

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender(next: ReactNode) {
      act(() => root.render(next));
    },
    unmount() {
      act(() => root.unmount());
      container?.remove();
    },
  };
}

afterEach(() => {
  container = undefined;
  document.body.innerHTML = "";
});

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 25);
  });

function stub(element: Element, name: string, value: number): void {
  Object.defineProperty(element, name, { value, configurable: true, writable: true });
}

const listOf = (host: HTMLElement): HTMLElement => {
  const element = host.querySelector<HTMLElement>('[role="list"]');
  if (element === null) {
    throw new Error("no waterfall");
  }
  return element;
};

const itemsOf = (root: HTMLElement): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>('[data-part="item"]'),
];

describe("Waterfall", () => {
  it("renders a labelled list with the layout facts and the spacer", () => {
    const view = render(<Waterfall items={ITEMS} label="Cards" />);
    const root = listOf(view.container);
    expect(root.getAttribute("role")).toBe("list");
    expect(root.getAttribute("aria-label")).toBe("Cards");
    expect(root.getAttribute("data-part")).toBe("container");
    expect(root.getAttribute("data-slot")).toBe("waterfall");
    expect(root.getAttribute("data-columns")).toBe("2");
    expect(root.getAttribute("data-count")).toBe("4");
    expect(itemsOf(root)).toHaveLength(4);
    const spacer = root.querySelector<HTMLElement>('[data-part="spacer"]');
    // Column 1: 50 + 8 + 30 + 8 + 20 = 116.
    // React serializes the primitive's style string through its style object, so
    // the attribute carries a trailing semicolon.
    expect(spacer?.getAttribute("style")).toBe("height: 116px;");
    expect(root.lastElementChild).toBe(spacer);
    view.unmount();
  });

  it("positions each item in its column as a listitem of the whole set", () => {
    const view = render(<Waterfall items={ITEMS} columns={2} gap={0} />);
    const root = listOf(view.container);
    const items = itemsOf(root);
    const first = items[0];
    expect(first?.getAttribute("role")).toBe("listitem");
    expect(first?.getAttribute("data-id")).toBe("a");
    expect(first?.getAttribute("data-column")).toBe("0");
    expect(first?.getAttribute("aria-setsize")).toBe("4");
    expect(first?.getAttribute("aria-posinset")).toBe("1");
    expect(first?.getAttribute("style")).toContain("top: 0px");
    expect(first?.getAttribute("style")).toContain("left: 0%");
    expect(first?.getAttribute("style")).toContain("width: 50%");
    expect(items[2]?.getAttribute("data-id")).toBe("c");
    expect(items[2]?.getAttribute("style")).toContain("top: 50px");
    expect(items[2]?.getAttribute("style")).toContain("left: 50%");
    view.unmount();
  });

  it("places JSX children in their items, in order", () => {
    const view = render(
      <Waterfall items={ITEMS}>
        <p data-card="a">Alpha</p>
        <p data-card="b">Beta</p>
      </Waterfall>,
    );
    const root = listOf(view.container);
    expect(root.querySelector('[data-card="a"]')?.textContent).toBe("Alpha");
    expect(root.querySelector('[data-card="b"]')?.textContent).toBe("Beta");
    expect(itemsOf(root)[0]?.contains(root.querySelector('[data-card="a"]'))).toBe(true);
    view.unmount();
  });

  it("accepts description children unchanged", () => {
    const cards: readonly Child[] = [
      { tag: "b", children: ["Alpha"] },
      { tag: "i", children: ["Beta"] },
    ];
    const view = render(<Waterfall items={ITEMS} children={cards} />);
    const root = listOf(view.container);
    expect(root.querySelector("b")?.textContent).toBe("Alpha");
    expect(root.querySelector("i")?.textContent).toBe("Beta");
    expect(itemsOf(root)[0]?.querySelector("b")).not.toBeNull();
    view.unmount();
  });

  it("re-lays out when the columns change", () => {
    const view = render(<Waterfall items={ITEMS} columns={2} gap={0} />);
    const root = listOf(view.container);
    expect(itemsOf(root).map((item) => item.getAttribute("data-column"))).toEqual([
      "0",
      "1",
      "1",
      "1",
    ]);
    view.rerender(<Waterfall items={ITEMS} columns={3} gap={0} />);
    expect(root.getAttribute("data-columns")).toBe("3");
    expect(itemsOf(root).map((item) => item.getAttribute("data-column"))).toEqual([
      "0",
      "1",
      "2",
      "2",
    ]);
    view.unmount();
  });

  it("makes the root its own scroller and reports the visible set on scroll", async () => {
    const onVisibleChange = vi.fn();
    const view = render(
      <Waterfall
        items={ITEMS}
        height={200}
        gap={8}
        onVisibleChange={onVisibleChange}
      />,
    );
    const root = listOf(view.container);
    expect(root.getAttribute("style")).toBe(
      "position: relative; overflow: auto; height: 200px;",
    );
    stub(root, "clientHeight", 60);
    stub(root, "scrollTop", 0);

    await act(async () => {
      root.dispatchEvent(new Event("scroll"));
      await frame();
    });

    // "a" is 0-100, "b" 0-50, "c" 58-88: all three intersect [0, 60).
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    expect(onVisibleChange).toHaveBeenLastCalledWith(["a", "b", "c"]);
    view.unmount();
  });

  it("renders trace rows the host wrapped in its own component", () => {
    function MyRow(props: { readonly value: string }) {
      return <WaterfallRow value={props.value}>{props.value}</WaterfallRow>;
    }
    const onChange = vi.fn();
    const view = render(
      <Waterfall label="Trace" onChange={onChange}>
        <MyRow value="a" />
        <MyRow value="b" />
      </Waterfall>,
    );
    const grid = view.container.querySelector('[role="treegrid"]');
    expect(grid).not.toBeNull();
    const rows = grid?.querySelectorAll('[role="row"]') ?? [];
    expect(rows).toHaveLength(2);
    act(() => {
      (rows[1] as HTMLElement).click();
    });
    expect(onChange).toHaveBeenLastCalledWith("b");
    expect(rows[1]?.getAttribute("aria-selected")).toBe("true");
    view.unmount();
  });
});

const TRACE: WaterfallData = [
  {
    value: "root",
    label: "Root",
    start: 0,
    duration: 100,
    children: [
      {
        value: "a",
        label: "Alpha",
        start: 0,
        duration: 40,
        children: [{ value: "a1", label: "Deep", start: 0, duration: 10 }],
      },
      { value: "b", label: "Beta", start: 40, duration: 60 },
    ],
  },
];

function Trace(props: {
  readonly controller?: ReturnType<typeof createWaterfallController>;
  readonly onChange?: (value: string) => void;
  readonly defaultExpanded?: readonly string[];
}) {
  const [expanded, setExpanded] = useState<readonly string[]>(props.defaultExpanded ?? ["root"]);
  return (
    <Waterfall
      label="Trace"
      items={TRACE}
      expanded={expanded}
      onExpandedChange={setExpanded}
      {...(props.controller ? { controller: props.controller } : {})}
      {...(props.onChange ? { onChange: props.onChange } : {})}
    >
      {visibleWaterfallRows(TRACE, expanded).map(({ item }) => (
        <WaterfallRow key={item.value} value={item.value}>
          {item.label}
        </WaterfallRow>
      ))}
    </Waterfall>
  );
}

describe("Waterfall trace keyboard and controller", () => {
  const rowsOf = (host: HTMLElement): HTMLElement[] => [
    ...host.querySelectorAll<HTMLElement>('[data-slot="waterfall-row"]'),
  ];
  const focused = (): string | undefined =>
    (document.activeElement as HTMLElement | null)?.dataset["value"];
  const key = (name: string): void => {
    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
      );
    });
  };

  it("marks the rows as treegrid rows with one tab stop", () => {
    const view = render(<Trace />);
    const rows = rowsOf(view.container);
    expect(rows.map((row) => row.getAttribute("aria-level"))).toEqual(["1", "2", "2"]);
    expect(rows.map((row) => row.getAttribute("aria-posinset"))).toEqual(["1", "1", "2"]);
    expect(rows.map((row) => row.getAttribute("aria-setsize"))).toEqual(["1", "2", "2"]);
    expect(rows.map((row) => row.getAttribute("aria-expanded"))).toEqual(["true", "false", null]);
    expect(rows.map((row) => row.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    view.unmount();
  });

  it("walks rows, expands, collapses and selects from the keyboard", () => {
    const onChange = vi.fn();
    const view = render(<Trace onChange={onChange} />);
    act(() => rowsOf(view.container)[0]?.focus());
    key("ArrowDown");
    expect(focused()).toBe("a");
    key("ArrowRight");
    expect(rowsOf(view.container).map((row) => row.dataset["value"])).toEqual(["root", "a", "a1", "b"]);
    // Right again would move into the row's cells, and these rows have none.
    key("ArrowDown");
    expect(focused()).toBe("a1");
    key("ArrowLeft");
    expect(focused()).toBe("a");
    key("ArrowLeft");
    expect(rowsOf(view.container)).toHaveLength(3);
    key("End");
    expect(focused()).toBe("b");
    key("Home");
    expect(focused()).toBe("root");
    key("b");
    expect(focused()).toBe("b");
    key("Enter");
    expect(onChange).toHaveBeenLastCalledWith("b");
    expect(rowsOf(view.container).map((row) => row.getAttribute("tabindex"))).toEqual(["-1", "-1", "0"]);
    view.unmount();
  });

  it("reveals a nested span: opens its ancestors and focuses its row", () => {
    const controller = createWaterfallController();
    const view = render(<Trace controller={controller} defaultExpanded={[]} />);
    expect(rowsOf(view.container)).toHaveLength(1);
    act(() => controller.reveal("a1"));
    expect(rowsOf(view.container).map((row) => row.dataset["value"])).toEqual(["root", "a", "a1", "b"]);
    expect(focused()).toBe("a1");
    act(() => controller.select("b"));
    expect(rowsOf(view.container)[3]?.getAttribute("aria-selected")).toBe("true");
    act(() => controller.collapse("a"));
    expect(rowsOf(view.container)).toHaveLength(3);
    act(() => controller.expand("a"));
    expect(rowsOf(view.container)).toHaveLength(4);
    view.unmount();
  });
});

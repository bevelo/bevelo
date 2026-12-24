// What a host builds on top of the compound Resizable: panels inside its own
// components, one panel's controller and reports, and its own keys.

import { act, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Resizable,
  ResizableHandle,
  ResizablePanel,
  createResizablePanelController,
} from "../src/resizable";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
});

const panelOf = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`#${id}`) as HTMLElement;
const sizeOf = (root: ParentNode, id: string) => Number(panelOf(root, id).dataset.size);
const separator = (root: ParentNode) => root.querySelector<HTMLElement>('[role="separator"]') as HTMLElement;

function send(target: Element, event: Event): void {
  act(() => {
    target.dispatchEvent(event);
  });
}

type SideProps = {
  readonly controller?: ReturnType<typeof createResizablePanelController>;
  readonly onResize?: (size: number, previous: number | undefined) => void;
  readonly onDragging?: (dragging: boolean) => void;
  readonly min?: number;
  readonly max?: number;
  readonly start?: number;
  readonly inertWhenCollapsed?: boolean;
  readonly disabled?: boolean;
  readonly children?: ReactNode;
};

/** A host component that brings its own panel and handle, the way an app wraps them. */
function Side(props: SideProps) {
  return (
    <>
      <ResizablePanel
        id="side"
        collapsible
        defaultSize={props.start ?? 20}
        minSize={props.min ?? 15}
        maxSize={props.max ?? 40}
        controller={props.controller}
        onResize={props.onResize}
        inertWhenCollapsed={props.inertWhenCollapsed}
      >
        {props.children}
      </ResizablePanel>
      <ResizableHandle disabled={props.disabled} onDragging={props.onDragging} />
    </>
  );
}

function Shell(props: SideProps) {
  return (
    <Resizable>
      <Side {...props} />
      <ResizablePanel id="main">Main</ResizablePanel>
    </Resizable>
  );
}

function measured(container: HTMLElement): void {
  const rect = (x: number, width: number) => () => new DOMRect(x, 0, width, 400);
  panelOf(container, "side").getBoundingClientRect = rect(0, 200);
  separator(container).getBoundingClientRect = rect(200, 1);
  panelOf(container, "main").getBoundingClientRect = rect(201, 800);
}

const pointer = (type: string, x: number, buttons = 1) =>
  Object.assign(
    new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons, clientX: x, clientY: 100 }),
    { isPrimary: true, pointerId: 1, pointerType: "mouse" },
  );

describe("panels inside host components", () => {
  it("mount their content once, in the first commit", () => {
    const mounts = vi.fn();
    function Content() {
      const [name] = useState(() => {
        mounts();
        return "list";
      });
      return <p>{name}</p>;
    }
    const view = render(<Shell><Content /></Shell>);
    const content = view.container.querySelector("p");
    expect(content?.textContent).toBe("list");
    expect(mounts).toHaveBeenCalledTimes(1);
    expect(sizeOf(view.container, "side")).toBe(20);
    expect(sizeOf(view.container, "main")).toBe(80);
    view.rerender(<Shell max={50}><Content /></Shell>);
    expect(view.container.querySelector("p")).toBe(content);
  });

  it("mount once when the group has no panel of its own", () => {
    const effects: string[] = [];
    function Content(props: { readonly name: string }) {
      useEffect(() => {
        effects.push(`+${props.name}`);
        return () => void effects.push(`-${props.name}`);
      }, [props.name]);
      return null;
    }
    const Main = () => <ResizablePanel id="main"><Content name="main" /></ResizablePanel>;
    render(<Resizable><Side><Content name="side" /></Side><Main /></Resizable>);
    expect(effects).toEqual(["+side", "+main"]);
  });

  it("render their content and their size on the server", () => {
    const html = renderToString(<Shell>list</Shell>);
    expect(html).toContain("list");
    expect(html).toContain("flex:20 1 0%");
  });
});

describe("a panel's controller and reports", () => {
  it("collapses, expands, resizes and reads its own panel", () => {
    const controller = createResizablePanelController();
    const onResize = vi.fn();
    render(<Shell controller={controller} onResize={onResize} />);
    expect(onResize.mock.calls).toEqual([[20, undefined]]);
    act(() => controller.resize(30));
    expect(controller.getSize()).toBe(30);
    act(() => controller.collapse());
    expect(controller.isCollapsed()).toBe(true);
    expect(controller.getSize()).toBe(0);
    act(() => controller.expand());
    expect(onResize.mock.calls.slice(1)).toEqual([[30, 20], [0, 30], [30, 0]]);
  });

  it("works on a panel whose handle is disabled", () => {
    const controller = createResizablePanelController();
    render(<Shell controller={controller} disabled start={0} />);
    expect(controller.isCollapsed()).toBe(true);
    act(() => controller.expand());
    act(() => controller.resize(25));
    expect(controller.getSize()).toBe(25);
  });

  it("reports a drag around its sizes, with the last size before the end", () => {
    const log: string[] = [];
    const view = render(
      <Shell onResize={(size) => log.push(size.toFixed(0))} onDragging={(on) => log.push(on ? "start" : "end")} />,
    );
    measured(view.container);
    log.length = 0;
    send(separator(view.container), pointer("pointerdown", 200));
    send(document.body, pointer("pointermove", 300));
    send(document.body, pointer("pointerup", 300, 0));
    expect(log).toEqual(["start", "30", "end"]);
    send(separator(view.container), pointer("pointerdown", 200));
    send(document.body, pointer("pointermove", 250));
    send(document.body, new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(log.slice(3)).toEqual(["start", "35", "30", "end"]);
  });

  it("ends a drag when the button came up unseen, or the handle is disabled", () => {
    const onDragging = vi.fn();
    const view = render(<Shell onDragging={onDragging} />);
    measured(view.container);
    send(separator(view.container), pointer("pointerdown", 200));
    send(document.body, pointer("pointermove", 300, 0));
    expect(onDragging.mock.calls).toEqual([[true], [false]]);
    expect(sizeOf(view.container, "side")).toBe(20);
    send(separator(view.container), pointer("pointerdown", 200));
    view.rerender(<Shell onDragging={onDragging} disabled />);
    send(document.body, pointer("pointermove", 300));
    expect(onDragging.mock.calls.slice(2)).toEqual([[true], [false]]);
    expect(sizeOf(view.container, "side")).toBe(20);
  });
});

describe("bounds that follow the window", () => {
  it("hold an open panel at its minimum, however far the minimum jumps", () => {
    const view = render(<Shell />);
    view.rerender(<Shell min={45} max={60} />);
    expect(sizeOf(view.container, "side")).toBe(45);
  });

  it("apply before a size asked for in the same commit", () => {
    const controller = createResizablePanelController();
    function Host(props: { readonly max: number; readonly size: number }) {
      useEffect(() => controller.resize(props.size), [props.size]);
      return <Side controller={controller} max={props.max} />;
    }
    const at = (max: number, size: number) => (
      <Resizable><Host max={max} size={size} /><ResizablePanel id="main" /></Resizable>
    );
    const view = render(at(40, 30));
    expect(controller.getSize()).toBe(30);
    view.rerender(at(60, 55));
    expect(controller.getSize()).toBe(55);
  });

  it("leave a collapsed panel collapsed", () => {
    const view = render(<Shell start={0} />);
    view.rerender(<Shell start={0} min={30} />);
    expect(sizeOf(view.container, "side")).toBe(0);
  });
});

describe("what a host may turn off", () => {
  it("keeps a collapsed panel's content live on request", () => {
    const view = render(<Shell start={0} />);
    expect(panelOf(view.container, "side").hasAttribute("inert")).toBe(true);
    view.rerender(<Shell start={0} inertWhenCollapsed={false} />);
    expect(panelOf(view.container, "side").hasAttribute("inert")).toBe(false);
  });

  it("leaves a key or a double-click the host prevented alone", () => {
    const view = render(
      <Resizable>
        <ResizablePanel id="side" collapsible defaultSize={20} minSize={15} />
        <ResizableHandle
          onKeyDownCapture={(event) => event.preventDefault()}
          onDoubleClick={(event) => event.preventDefault()}
        />
        <ResizablePanel id="main" />
      </Resizable>,
    );
    for (const key of ["ArrowRight", "Enter", "Home"]) {
      send(separator(view.container), new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
    send(separator(view.container), new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    expect(sizeOf(view.container, "side")).toBe(20);
  });
});

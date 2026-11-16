// The structural primitives, mounted: one table over the twenty wrappers.
//
// What every wrapper promises is the same, so the suite is a table: the
// component mounts, the element the core renders is in the document, and the
// host's own channels - className and data-* - reach that element. That is the
// half of the React API the kit's attributes do not cover, and it is what makes
// a primitive usable inside a host's own layout.

import { act, cloneElement, createRef } from "react";
import type { ReactElement, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Schedule } from "@ui-kit/core";
import { Alert } from "../src/alert";
import { AspectRatio } from "../src/aspect-ratio";
import { Badge } from "../src/badge";
import { Breadcrumb } from "../src/breadcrumb";
import { Card } from "../src/card";
import { ContextMenu } from "../src/context-menu";
import { Direction } from "../src/direction";
import { EmptyState } from "../src/empty-state";
import { ErrorState } from "../src/error-state";
import { IconButton } from "../src/icon-button";
import { Image } from "../src/image";
import { InputGroup } from "../src/input-group";
import { Item } from "../src/item";
import { Kbd } from "../src/kbd";
import { Loader } from "../src/loader";
import { NativeSelect } from "../src/native-select";
import { SheetDrawer } from "../src/drawer";
import { Sheet } from "../src/sheet";
import { Sidebar } from "../src/sidebar";
import { Skeleton } from "../src/skeleton";
import { Spinner } from "../src/spinner";
import { Steps } from "../src/steps";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A clock that never runs: a component that arms a delay cannot fire it. */
const idle: Schedule = () => ({ cancel() {} });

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

/** The element the component rendered, wherever the layer root put it. */
function element(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error('no element for ' + selector);
  }
  return found;
}

interface Case {
  readonly name: string;
  readonly node: ReactNode;
  /** The element the component's root is (the panel, for a portalled one). */
  readonly selector: string;
  /** Whether the component renders a content slot a React child lands in. */
  readonly slot: boolean;
}

const CASES: readonly Case[] = [
  { name: "Alert", selector: '[data-slot="alert"]', slot: true, node: <Alert title="Heads up" description="A message." /> },
  { name: "AspectRatio", selector: '[data-slot="aspect-ratio"]', slot: true, node: <AspectRatio ratio={16 / 9} /> },
  { name: "Badge", selector: '[data-slot="badge"]', slot: true, node: <Badge label="New" /> },
  {
    name: "Breadcrumb",
    selector: '[data-slot="breadcrumb"]',
    slot: false,
    node: <Breadcrumb items={[{ id: "home", label: "Home", href: "/" }, { id: "here", label: "Here" }]} />,
  },
  { name: "Card", selector: '[data-slot="card"]', slot: true, node: <Card title="Summary" description="This month." /> },
  {
    name: "ContextMenu",
    selector: '[data-slot="context-menu"]',
    slot: false,
    node: <ContextMenu items={[{ id: "copy", label: "Copy" }]} x={10} y={20} schedule={idle} />,
  },
  { name: "Direction", selector: '[data-slot="direction"]', slot: true, node: <Direction direction="rtl" /> },
  { name: "EmptyState", selector: '[data-slot="empty-state"]', slot: true, node: <EmptyState title="Nothing here" /> },
  { name: "ErrorState", selector: '[data-slot="error-state"]', slot: true, node: <ErrorState title="It failed" /> },
  { name: "IconButton", selector: '[data-slot="icon-button-wrapper"]', slot: true, node: <IconButton label="Copy" /> },
  { name: "Image", selector: '[data-slot="image"]', slot: false, node: <Image src="/ada.png" alt="Ada" /> },
  { name: "InputGroup", selector: '[data-slot="input-group"]', slot: true, node: <InputGroup label="Search" /> },
  { name: "Item", selector: '[data-slot="item"]', slot: true, node: <Item title="Row" /> },
  { name: "Kbd", selector: '[data-slot="kbd"]', slot: false, node: <Kbd keys={["Ctrl", "K"]} /> },
  { name: "Loader", selector: '[data-slot="loader"]', slot: false, node: <Loader loading label="Saving" schedule={idle} /> },
  {
    name: "NativeSelect",
    selector: '[data-slot="native-select-wrapper"]',
    slot: false,
    node: <NativeSelect label="Country" options={[{ value: "gb", label: "United Kingdom" }]} />,
  },
  { name: "Sheet", selector: '[data-slot="sheet-content"]', slot: true, node: <Sheet open label="Filters" /> },
  { name: "SheetDrawer", selector: '[data-slot="sheet-content"]', slot: true, node: <SheetDrawer open label="Filters" /> },
  { name: "Sidebar", selector: '[data-slot="sidebar"]', slot: true, node: <Sidebar label="Navigation" /> },
  { name: "Skeleton", selector: '[data-slot="skeleton"]', slot: false, node: <Skeleton /> },
  { name: "Spinner", selector: '[data-slot="spinner"]', slot: false, node: <Spinner /> },
  {
    name: "Steps",
    selector: '[data-slot="steps"]',
    slot: false,
    node: <Steps items={[{ id: "one", label: "One" }]} current="one" />,
  },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("every structural primitive", () => {
  for (const entry of CASES) {
    it(entry.name + " mounts and forwards className and data-*", () => {
      const withChannels = (node: ReactNode, child?: ReactNode): ReactNode =>
        cloneElement(node as ReactElement<Record<string, unknown>>, {
          className: "host-name",
          "data-testid": "primitive",
          "data-kind": "table",
        }, child ?? undefined);
      const view = render(withChannels(entry.node, entry.slot ? <span data-child="1">body</span> : undefined));
      const root = element(entry.selector);
      expect(root.classList.contains("host-name")).toBe(true);
      expect(root.getAttribute("data-testid")).toBe("primitive");
      expect(root.getAttribute("data-kind")).toBe("table");
      if (entry.slot) {
        expect(root.querySelector('[data-child="1"]'), entry.name + " did not portal its child").not.toBeNull();
      }
      view.unmount();
    });
  }
});

describe("the wrapper surface", () => {
  it("hands ref the instance, whose element is the component", () => {
    const ref = createRef<{ element: HTMLElement } | null>();
    const view = render(<Badge ref={ref} label="New" />);
    expect(ref.current?.element).toBe(element('[data-slot="badge"]'));
    view.unmount();
  });

  it("takes the host's style on the component's element beside the kit's own", () => {
    const view = render(<Skeleton style={{ width: "40%" }} />);
    const root = element('[data-slot="skeleton"]');
    expect(root.style.width).toBe("40%");
    view.unmount();
  });

  it("removes a channel the host stopped passing", () => {
    const quiet = (tone: boolean): ReactNode => (
      <Badge label="New" data-tone={tone ? "quiet" : undefined} className={tone ? "tone" : undefined} />
    );
    const view = render(quiet(true));
    const root = element('[data-slot="badge"]');
    expect(root.getAttribute("data-tone")).toBe("quiet");
    expect(root.classList.contains("tone")).toBe(true);
    view.rerender(quiet(false));
    expect(root.hasAttribute("data-tone")).toBe(false);
    expect(root.classList.contains("tone")).toBe(false);
    view.unmount();
  });
});

// The React tabs, on the headless primitive: the whole component's markup and
// selection, the roving tab stop and the DOM focus the adapter moves, the
// controlled value, the panels and their ids, and the composition surface
// (TabsList/TabsTab/TabsTab/TabsPanel).

import { act, createElement } from "react";
import type { ReactElement } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../src/tabs";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.innerHTML = "";
});

function render(node: ReactElement): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

const items = [
  { value: "one", label: "One", content: ["First"] },
  { value: "two", label: "Two", content: ["Second"] },
  { value: "three", label: "Three" },
];

const tabs = (host: ParentNode): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-part="tab"]'),
];
const tab = (host: ParentNode, value: string): HTMLButtonElement | undefined =>
  tabs(host).find((element) => element.id.endsWith("-tab-" + value));
const panels = (host: ParentNode): HTMLElement[] => [
  ...host.querySelectorAll<HTMLElement>('[data-part="panel"]'),
];
const panel = (host: ParentNode, value: string): HTMLElement | undefined =>
  panels(host).find((element) => element.id.endsWith("-panel-" + value));
const tabStops = (host: ParentNode): HTMLElement[] =>
  tabs(host).filter((element) => element.getAttribute("tabindex") === "0");
const click = (element: Element): void => {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
};
const press = (element: Element, key: string): boolean => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    element.dispatchEvent(event);
  });
  return event.defaultPrevented;
};

describe("Tabs", () => {
  it("renders the tablist, one tab per item and every panel", () => {
    const host = render(createElement(Tabs, { id: "t", label: "Sections", items }));
    const tablist = host.querySelector<HTMLElement>("[role=tablist]");
    expect(tablist?.getAttribute("data-part")).toBe("list");
    expect(tablist?.getAttribute("data-slot")).toBe("tabs-list");
    expect(tablist?.getAttribute("aria-label")).toBe("Sections");
    expect(tablist?.hasAttribute("aria-orientation")).toBe(false);
    expect(tabs(host)).toHaveLength(3);
    expect(panels(host)).toHaveLength(3);
    expect(tab(host, "one")?.id).toBe("t-tab-one");
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("false");
    expect(tab(host, "one")?.getAttribute("aria-controls")).toBe("t-panel-one");
    expect(panel(host, "one")?.getAttribute("role")).toBe("tabpanel");
    expect(panel(host, "one")?.getAttribute("aria-labelledby")).toBe("t-tab-one");
    expect(panel(host, "one")?.hasAttribute("hidden")).toBe(false);
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(true);
    expect(panel(host, "one")?.textContent).toBe("First");
    expect(host.querySelector('[data-slot="tabs"]')?.getAttribute("data-orientation")).toBe(
      "horizontal",
    );
  });

  it("selects on a click and reports the value once", async () => {
    const seen: string[] = [];
    const host = render(
      createElement(Tabs, { items, onChange: (value: string) => seen.push(value) }),
    );
    click(tab(host, "two") as Element);
    expect(seen).toEqual(["two"]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
    // The previous panel stays painted while it animates out.
    expect(panel(host, "one")?.hasAttribute("data-ending-style")).toBe(true);
    await vi.waitFor(() => expect(panel(host, "one")?.hasAttribute("hidden")).toBe(true));
    expect(tabStops(host)).toEqual([tab(host, "two")]);
  });

  it("refuses a disabled tab's press", () => {
    const seen: string[] = [];
    const host = render(
      createElement(Tabs, {
        items: [
          { value: "one", label: "One" },
          { value: "two", label: "Two", disabled: true },
        ],
        onChange: (value: string) => seen.push(value),
      }),
    );
    expect(tab(host, "two")?.getAttribute("aria-disabled")).toBe("true");
    click(tab(host, "two") as Element);
    expect(seen).toEqual([]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves focus and selection with the arrow keys", () => {
    const seen: string[] = [];
    const host = render(
      createElement(Tabs, { items, onChange: (value: string) => seen.push(value) }),
    );
    expect(press(tab(host, "one") as Element, "ArrowRight")).toBe(true);
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(seen).toEqual(["two"]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "two")?.hasAttribute("hidden")).toBe(false);
  });

  it("follows the live reading direction for horizontal arrows", () => {
    const host = render(createElement(Tabs, { items }));
    const root = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    if (root === null) throw new Error("no tabs root");
    root.style.direction = "rtl";

    expect(press(tab(host, "one") as Element, "ArrowLeft")).toBe(true);
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");

    press(tab(host, "two") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "one"));
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves only focus in manual mode and selects on Enter", () => {
    const seen: string[] = [];
    const host = render(
      createElement(Tabs, {
        items,
        activationMode: "manual",
        onChange: (value: string) => seen.push(value),
      }),
    );
    press(tab(host, "one") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "two"));
    expect(seen).toEqual([]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    press(tab(host, "two") as Element, "Enter");
    expect(seen).toEqual(["two"]);
  });

  it("renders a host value and reports a press without applying it", () => {
    const seen: string[] = [];
    const host = render(
      createElement(Tabs, {
        items,
        value: "one",
        onChange: (value: string) => seen.push(value),
      }),
    );
    click(tab(host, "two") as Element);
    expect(seen).toEqual(["two"]);
    expect(tab(host, "one")?.getAttribute("aria-selected")).toBe("true");
    act(() => {
      root?.render(
        createElement(Tabs, {
          items,
          value: "two",
          onChange: (value: string) => seen.push(value),
        }),
      );
    });
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
  });

  it("omits the inactive panels and their references when mountAllPanels is off", () => {
    const host = render(createElement(Tabs, { items, mountAllPanels: false, id: "t" }));
    expect(panels(host)).toHaveLength(1);
    expect(panel(host, "one")).toBeDefined();
    expect(tab(host, "two")?.hasAttribute("aria-controls")).toBe(false);
    expect(tab(host, "one")?.getAttribute("aria-controls")).toBe("t-panel-one");
  });

  it("writes the direction of the selection change onto the root, the tabs and the panels", () => {
    const host = render(createElement(Tabs, { items }));
    const root_ = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    expect(root_?.getAttribute("data-activation-direction")).toBe("none");
    click(tab(host, "two") as Element);
    expect(root_?.getAttribute("data-activation-direction")).toBe("right");
    expect(tab(host, "two")?.getAttribute("data-activation-direction")).toBe("right");
    expect(panel(host, "two")?.getAttribute("data-activation-direction")).toBe("right");
    click(tab(host, "one") as Element);
    expect(root_?.getAttribute("data-activation-direction")).toBe("left");
  });

  it("renders the indicator only when the host opts in", () => {
    expect(render(createElement(Tabs, { items })).querySelector("[data-part=indicator]")).toBeNull();
    const host = render(createElement(Tabs, { items, indicator: true }));
    const indicator = host.querySelector<HTMLElement>('[data-part="indicator"]');
    expect(indicator?.getAttribute("data-slot")).toBe("tabs-indicator");
    expect(indicator?.getAttribute("role")).toBe("presentation");
    expect(indicator?.parentElement?.getAttribute("role")).toBe("tablist");
    // The measurement runs after mount: the list is the containing block and the
    // indicator has been placed (jsdom has no layout, so the boxes are zero).
    expect(indicator?.parentElement?.style.position).toBe("relative");
    expect(indicator?.style.getPropertyValue("--active-tab-width")).toBe("0px");
    expect(indicator?.hasAttribute("data-visible")).toBe(true);
  });

  it("puts the host's unknown props on the root and keeps the id as an id prefix", () => {
    const host = render(
      createElement(Tabs, { items, id: "t", className: "host", "data-testid": "tabs" }),
    );
    const root_ = host.querySelector<HTMLElement>('[data-slot="tabs"]');
    expect(root_?.className).toBe("host");
    expect(root_?.getAttribute("data-testid")).toBe("tabs");
    expect(root_?.hasAttribute("id")).toBe(false);
  });

  it("renders the same ids on the server as on the client", () => {
    const html = renderToString(createElement(Tabs, { items, defaultValue: "two" }));
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain("-panel-two");

    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);
    const errors: unknown[] = [];
    act(() => {
      hydrateRoot(host, createElement(Tabs, { items, defaultValue: "two" }), {
        onRecoverableError: (error: unknown) => errors.push(error),
      });
    });
    expect(errors).toEqual([]);
    expect(tab(host, "two")?.getAttribute("aria-selected")).toBe("true");
  });
});

describe("Tabs composition", () => {
  const composed = (extra: Record<string, unknown> = {}): ReactElement =>
    createElement(
      Tabs,
      { defaultValue: "account", ...extra },
      createElement(
        TabsList,
        { "aria-label": "Settings" },
        createElement(TabsTab, { value: "account" }, "Account"),
        createElement(TabsTab, { value: "password" }, "Password"),
      ),
      createElement(TabsPanel, { value: "account" }, "Update your name."),
      createElement(TabsPanel, { value: "password" }, "Choose a new password."),
    );

  it("renders a composed tree from the values the parts name", () => {
    const host = render(composed());
    const tablist = host.querySelector<HTMLElement>("[role=tablist]");
    expect(tablist?.getAttribute("data-part")).toBe("list");
    expect(tablist?.getAttribute("aria-label")).toBe("Settings");
    expect(tabs(host).map((element) => element.textContent)).toEqual(["Account", "Password"]);
    expect(tabs(host)).toHaveLength(2);
    expect(tab(host, "account")?.getAttribute("aria-selected")).toBe("true");
    expect(tab(host, "password")?.getAttribute("aria-selected")).toBe("false");
    expect(panel(host, "account")?.hasAttribute("hidden")).toBe(false);
    expect(panel(host, "password")?.hasAttribute("hidden")).toBe(true);
    expect(panel(host, "account")?.textContent).toBe("Update your name.");
  });

  it("selects on a click and reports through the root's handler", () => {
    const seen: string[] = [];
    const host = render(composed({ onChange: (value: string) => seen.push(value) }));
    click(tab(host, "password") as Element);
    expect(seen).toEqual(["password"]);
    expect(tab(host, "password")?.getAttribute("aria-selected")).toBe("true");
    expect(panel(host, "password")?.hasAttribute("hidden")).toBe(false);
  });

  it("refuses a disabled part", () => {
    const seen: string[] = [];
    const host = render(
      createElement(
        Tabs,
        { defaultValue: "a", onChange: (value: string) => seen.push(value) },
        createElement(
          TabsList,
          null,
          createElement(TabsTab, { value: "a" }, "A"),
          createElement(TabsTab, { value: "b", disabled: true }, "B"),
        ),
        createElement(TabsPanel, { value: "a" }, "one"),
        createElement(TabsPanel, { value: "b" }, "two"),
      ),
    );
    expect(tab(host, "b")?.getAttribute("aria-disabled")).toBe("true");
    click(tab(host, "b") as Element);
    expect(seen).toEqual([]);
    expect(tab(host, "a")?.getAttribute("aria-selected")).toBe("true");
  });

  it("moves focus between the parts with the arrow keys", () => {
    const host = render(composed());
    press(tab(host, "account") as Element, "ArrowRight");
    expect(document.activeElement).toBe(tab(host, "password"));
    expect(tab(host, "password")?.getAttribute("aria-selected")).toBe("true");
  });

  it("still calls the host's own key handler after the kit's", () => {
    const seen: string[] = [];
    const host = render(
      createElement(
        Tabs,
        { defaultValue: "a" },
        createElement(
          TabsList,
          null,
          createElement(TabsTab, {
            value: "a",
            onKeyDown: () => seen.push("host"),
          }, "A"),
          createElement(TabsTab, { value: "b" }, "B"),
        ),
        createElement(TabsPanel, { value: "a" }, "one"),
        createElement(TabsPanel, { value: "b" }, "two"),
      ),
    );
    press(tab(host, "a") as Element, "ArrowRight");
    expect(seen).toEqual(["host"]);
    expect(document.activeElement).toBe(tab(host, "b"));
  });

  it("says how to wire a part used outside its tabs", () => {
    expect(() => render(createElement(TabsList, null, "x"))).toThrow(/must be rendered inside <Tabs>/u);
    expect(() => render(createElement(TabsPanel, { value: "a" }, "x"))).toThrow(
      /must be rendered inside <Tabs>/u,
    );
  });

  it("says which value a part names that no item has", () => {
    expect(() =>
      render(
        createElement(
          Tabs,
          { defaultValue: "a" },
          createElement(
            TabsList,
            null,
            createElement(TabsTab, { value: "a" }, "A"),
          ),
          createElement(TabsPanel, { value: "missing" }, "x"),
        ),
      ),
    ).toThrow(/no item has that value/u);
  });

  it("passes props on a part through to its element", () => {
    const host = render(
      createElement(
        Tabs,
        { defaultValue: "a" },
        createElement(
          TabsList,
          { className: "row", "data-testid": "list" },
          createElement(TabsTab, { value: "a", className: "first" }, "A"),
        ),
        createElement(TabsPanel, { value: "a", className: "body" }, "one"),
      ),
    );
    expect(host.querySelector("[role=tablist]")?.className).toBe("row");
    expect(tab(host, "a")?.className).toContain("first");
    expect(panel(host, "a")?.className).toContain("body");
  });

  it("falls back to the item's label and content when a part is empty", () => {
    const host = render(
      createElement(
        Tabs,
        {
          defaultValue: "a",
          items: [
            { value: "a", label: "Alpha", content: [{ tag: "p", children: ["Body"] }] },
          ],
        },
        createElement(TabsList, null, createElement(TabsTab, { value: "a" })),
        createElement(TabsPanel, { value: "a" }),
      ),
    );
    expect(tab(host, "a")?.textContent).toBe("Alpha");
    expect(panel(host, "a")?.querySelector("p")?.textContent).toBe("Body");
  });
});

it("keeps one hook order when a composed panel mounts on selection", () => {
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  const tabs = (value: string): ReactElement => (
    <Tabs value={value} mountAllPanels={false}>
      <div>
        <TabsList>
          <TabsTab value="one">One</TabsTab>
          <TabsTab value="two">Two</TabsTab>
        </TabsList>
        <TabsPanel value="one">First</TabsPanel>
        <TabsPanel value="two">Second</TabsPanel>
      </div>
    </Tabs>
  );
  render(tabs("one"));
  act(() => root?.render(tabs("two")));
  expect(report.mock.calls).toEqual([]);
  report.mockRestore();
});

it("keeps a composed panel mounted, hidden and inert while it is inactive when it says keepMounted", () => {
  const tabs = (value: string): ReactElement => (
    <Tabs value={value} mountAllPanels={false}>
      <div>
        <TabsList>
          <TabsTab value="one">One</TabsTab>
          <TabsTab value="two">Two</TabsTab>
          <TabsTab value="three">Three</TabsTab>
        </TabsList>
        <TabsPanel value="one">First</TabsPanel>
        <TabsPanel value="two" keepMounted>
          Second
        </TabsPanel>
        <TabsPanel value="three">Third</TabsPanel>
      </div>
    </Tabs>
  );
  const host = render(tabs("one"));
  const kept = panel(host, "two");
  expect(kept?.textContent).toBe("Second");
  expect(kept?.hidden).toBe(true);
  expect(kept?.hasAttribute("inert")).toBe(true);
  expect(tab(host, "two")?.getAttribute("aria-controls")).toBe(kept?.id);
  expect(panel(host, "three")).toBeUndefined();
  act(() => root?.render(tabs("two")));
  expect(panel(host, "two")?.hidden).toBe(false);
  expect(panel(host, "two")?.hasAttribute("inert")).toBe(false);
});

it("omits a panel without keepMounted when mountAllPanels is off", () => {
  const tabs = (value: string): ReactElement => (
    <Tabs value={value} mountAllPanels={false}>
      <div>
        <TabsList>
          <TabsTab value="one">One</TabsTab>
          <TabsTab value="two">Two</TabsTab>
        </TabsList>
        <TabsPanel value="one">First</TabsPanel>
        <TabsPanel value="two">Second</TabsPanel>
      </div>
    </Tabs>
  );
  const host = render(tabs("one"));
  expect(panel(host, "two")).toBeUndefined();
});

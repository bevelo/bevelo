// Behavioral and SSR parity tests for all 18 Vue components added to match
// the React + Solid adapter surface.

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createSSRApp, defineComponent, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import * as VueRoot from "../src/index";
import { Alert } from "../src/alert";
import { AspectRatio } from "../src/aspect-ratio";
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
import { Loader } from "../src/loader";
import { NativeSelect } from "../src/native-select";
import { Sheet, SheetDrawer } from "../src/sheet";
import { Sidebar } from "../src/sidebar";
import { SortableEngine, type SortableEngineApi } from "../src/sortable-engine";
import { Steps } from "../src/steps";

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function mountVue(
  component: unknown,
  options: { props?: Record<string, unknown>; slots?: Record<string, () => unknown> } = {},
) {
  return mount(
    defineComponent({
      setup: () => () => h(component as never, options.props as never, options.slots as never),
    }),
  );
}

describe("Vue framework parity components", () => {
  it("re-exports all 18 parity components from root entry", () => {
    for (const key of [
      "Alert",
      "AspectRatio",
      "Breadcrumb",
      "Card",
      "ContextMenu",
      "Direction",
      "EmptyState",
      "ErrorState",
      "IconButton",
      "Image",
      "InputGroup",
      "Item",
      "Loader",
      "NativeSelect",
      "Sheet",
      "SheetDrawer",
      "Sidebar",
      "SortableEngine",
      "Steps",
    ] as const) {
      expect(VueRoot[key]).toBeDefined();
    }
  });

  it("Alert renders title/description and dismisses via close button", async () => {
    const onDismiss = vi.fn();
    const wrapper = mountVue(Alert, {
      props: {
        variant: "warning",
        title: "Heads up",
        description: "Check settings",
        leading: "!",
        dismissible: true,
        onDismiss,
      },
      slots: { default: () => "Extra info" },
    });
    expect(wrapper.element.getAttribute("data-variant")).toBe("warning");
    expect(wrapper.text()).toContain("Heads up");
    expect(wrapper.text()).toContain("Extra info");
    await wrapper.find('[data-part="close"]').trigger("click");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("AspectRatio sets aspect ratio and marks invalid ratios", () => {
    const valid = mountVue(AspectRatio, {
      props: { ratio: 16 / 9 },
      slots: { default: () => "Media" },
    });
    expect(valid.element.getAttribute("style")).toContain("aspect-ratio");
    expect(valid.element.hasAttribute("data-unusable-ratio")).toBe(false);
    valid.unmount();

    const invalid = mountVue(AspectRatio, { props: { ratio: 0 } });
    expect(invalid.element.hasAttribute("data-unusable-ratio")).toBe(true);
    invalid.unmount();
  });

  it("Breadcrumb truncates middle items and reports link navigation", async () => {
    const onNavigate = vi.fn();
    const wrapper = mountVue(Breadcrumb, {
      props: {
        maxItems: 3,
        items: [
          { label: "Home", href: "/" },
          { label: "Docs", href: "/docs" },
          { label: "Components", href: "/docs/c" },
          { label: "Breadcrumb" },
        ],
        onNavigate,
      },
    });
    expect(wrapper.find('[data-part="ellipsis"]').exists()).toBe(true);
    expect(wrapper.find('[aria-current="page"]').text()).toBe("Breadcrumb");
    await wrapper.find("a").trigger("click");
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate.mock.calls[0]?.[0]?.label).toBe("Home");
    wrapper.unmount();
  });

  it("Card and Direction render semantic markup and inherited direction", () => {
    const card = mountVue(Card, {
      props: { title: "Plan", description: "Pro tier", action: "Upgrade", footer: "Billed yearly" },
      slots: { default: () => "Details" },
    });
    expect(card.text()).toContain("Plan");
    expect(card.text()).toContain("Upgrade");
    expect(card.text()).toContain("Details");
    expect(card.text()).toContain("Billed yearly");
    card.unmount();

    const dir = mountVue(Direction, {
      props: { direction: "rtl" },
      slots: { default: () => "Text" },
    });
    expect(dir.element.getAttribute("dir")).toBe("rtl");
    expect(dir.text()).toContain("Text");
    dir.unmount();
  });

  it("ContextMenu opens at coordinates via controller and selects menu items", async () => {
    const controller: { api?: { openAt(x: number, y: number): void } } = {};
    const onSelect = vi.fn();
    const wrapper = mountVue(ContextMenu, {
      props: {
        controller,
        label: "Actions",
        items: [{ id: "copy", label: "Copy" }],
        onSelect,
      },
    });
    expect(controller.api).toBeDefined();
    controller.api?.openAt(32, 64);
    await nextTick();
    const item = document.body.querySelector('[role="menuitem"]') as HTMLElement | null;
    expect(item).not.toBeNull();
    item?.click();
    await nextTick();
    expect(onSelect).toHaveBeenCalledWith("copy");
    wrapper.unmount();
  });

  it("EmptyState and ErrorState render status semantics and handle retry", async () => {
    const empty = mountVue(EmptyState, {
      props: { title: "No results", description: "Try again", headingLevel: 3, icon: "*", action: "Reset" },
    });
    expect(empty.find("h3").text()).toBe("No results");
    expect(empty.text()).toContain("Reset");
    empty.unmount();

    const onRetry = vi.fn();
    const err = mountVue(ErrorState, {
      props: { title: "Failed", retryLabel: "Reload", onRetry },
    });
    expect(err.element.getAttribute("role")).toBe("alert");
    await err.find('[data-part="retry"]').trigger("click");
    expect(onRetry).toHaveBeenCalledTimes(1);
    err.unmount();
  });

  it("IconButton and InputGroup wire press handlers and addons", async () => {
    const onClick = vi.fn();
    const ib = mountVue(IconButton, {
      props: { label: "Favorite", active: true, onClick },
      slots: { default: () => "★" },
    });
    const btn = ib.find("button");
    expect(btn.attributes("aria-label")).toBe("Favorite");
    expect(btn.attributes("aria-pressed")).toBe("true");
    await btn.trigger("click");
    expect(onClick).toHaveBeenCalledTimes(1);
    ib.unmount();

    const onButtonClick = vi.fn();
    const ig = mountVue(InputGroup, {
      props: { addonStart: "https://", addonEnd: ".com", buttonLabel: "Go", onButtonClick },
      slots: { default: () => h("input", { "aria-label": "Domain" }) },
    });
    expect(ig.text()).toContain("https://");
    expect(ig.text()).toContain(".com");
    await ig.find("button").trigger("click");
    expect(onButtonClick).toHaveBeenCalledTimes(1);
    ig.unmount();
  });

  it("Image falls back on error and Item toggles flat vs swipe structure", async () => {
    const onStatusChange = vi.fn();
    const img = mountVue(Image, {
      props: { src: "https://example.com/a.png", alt: "Avatar", fallback: "No pic", onStatusChange },
    });
    await img.find("img").trigger("error");
    expect(onStatusChange).toHaveBeenCalledWith("error");
    expect(img.find('[data-part="fallback"]').text()).toBe("No pic");
    img.unmount();

    const flat = mountVue(Item, { props: { title: "Row", description: "Desc", meta: "1m" } });
    expect(flat.find('[data-part="swipe-row"]').exists()).toBe(false);
    expect(flat.text()).toContain("Row");
    flat.unmount();

    const swipe = mountVue(Item, { props: { title: "Swipe", actionsEnd: "Delete" } });
    expect(swipe.find('[data-part="swipe-row"]').exists()).toBe(true);
    expect(swipe.text()).toContain("Delete");
    swipe.unmount();
  });

  it("Loader delays visibility using timers and notifies onVisibleChange", async () => {
    vi.useFakeTimers();
    const onVisibleChange = vi.fn();
    const wrapper = mountVue(Loader, {
      props: { loading: true, delay: 100, label: "Fetching", onVisibleChange },
    });
    await nextTick();
    expect(wrapper.element.getAttribute("data-state")).toBe("waiting");
    vi.advanceTimersByTime(100);
    await nextTick();
    expect(wrapper.element.getAttribute("data-visible")).toBe("");
    expect(onVisibleChange).toHaveBeenCalledWith(true);
    wrapper.unmount();
  });

  it("NativeSelect renders prompt and options and reports change", async () => {
    const onChange = vi.fn();
    const wrapper = mountVue(NativeSelect, {
      props: {
        label: "Country",
        placeholder: "Choose",
        options: [
          { value: "us", label: "US" },
          { value: "uk", label: "UK" },
        ],
        onChange,
      },
    });
    const select = wrapper.find("select");
    expect(select.findAll("option")).toHaveLength(3);
    await select.setValue("uk");
    expect(onChange).toHaveBeenCalledWith("uk");
    wrapper.unmount();
  });

  it("Sheet and SheetDrawer portal modal dialogs and dismiss on close press", async () => {
    const onDismiss = vi.fn();
    const wrapper = mountVue(Sheet, {
      props: { open: true, label: "Filters", description: "Refine results", onDismiss },
      slots: { default: () => "Body content" },
    });
    await nextTick();
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain("Body content");
    const closeBtn = dialog?.querySelector('[data-part="close"]') as HTMLElement | null;
    closeBtn?.click();
    await nextTick();
    expect(onDismiss).toHaveBeenCalledWith("close-press");
    wrapper.unmount();

    const drawer = mountVue(SheetDrawer, { props: { open: true, side: "left", label: "Drawer" } });
    await nextTick();
    expect(document.body.querySelector('[role="dialog"]')?.getAttribute("data-side")).toBe("left");
    drawer.unmount();
  });

  it("Sidebar, SortableEngine, and Steps render state and interactive controls", async () => {
    const sidebar = mountVue(Sidebar, {
      props: { defaultOpen: false, label: "Main nav" },
      slots: { default: () => "Links" },
    });
    expect(sidebar.element.getAttribute("data-state")).toBe("collapsed");
    expect(sidebar.find("nav").attributes("aria-label")).toBe("Main nav");
    sidebar.unmount();

    const controller: { api?: SortableEngineApi } = {};
    const sortable = mountVue(SortableEngine, {
      props: { items: ["one", "two"], handle: true, label: "Tasks", controller },
    });
    expect(controller.api?.order()).toEqual(["one", "two"]);
    expect(sortable.findAll('[data-part="handle"]')).toHaveLength(2);
    sortable.unmount();

    const onSelect = vi.fn();
    const steps = mountVue(Steps, {
      props: {
        current: "two",
        items: [
          { id: "one", label: "First" },
          { id: "two", label: "Second" },
        ],
        onSelect,
      },
    });
    const buttons = steps.findAll("button");
    expect(buttons).toHaveLength(2);
    await buttons[0]?.trigger("click");
    expect(onSelect).toHaveBeenCalledWith("one");
    steps.unmount();
  });

  it("renders all 18 parity components safely under SSR", async () => {
    const cases: Array<[unknown, Record<string, unknown>]> = [
      [Alert, { title: "Alert" }],
      [AspectRatio, { ratio: 1 }],
      [Breadcrumb, { items: [{ label: "Home" }] }],
      [Card, { title: "Card" }],
      [ContextMenu, { label: "Ctx", items: [{ id: "a", label: "A" }] }],
      [Direction, { direction: "ltr" }],
      [EmptyState, { title: "Empty" }],
      [ErrorState, { title: "Error" }],
      [IconButton, { label: "Icon" }],
      [Image, { src: "/x.png", alt: "Img" }],
      [InputGroup, { addonStart: "$" }],
      [Item, { title: "Item" }],
      [Loader, { loading: true }],
      [NativeSelect, { label: "Sel", options: [{ value: "a", label: "A" }] }],
      [Sheet, { open: true, label: "Sheet" }],
      [Sidebar, { label: "Nav" }],
      [SortableEngine, { items: ["a", "b"], label: "Sort" }],
      [Steps, { items: [{ id: "1", label: "Step 1" }], current: "1" }],
    ];
    for (const [Comp, props] of cases) {
      const html = await renderToString(createSSRApp({ render: () => h(Comp as never, props) }));
      expect(typeof html).toBe("string");
      expect(html.length).toBeGreaterThan(0);
    }
  });
});

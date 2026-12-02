// Behavior tests for Svelte components that share the React and Solid adapter
// surface: each one mounts and is driven through its public props.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import * as SvelteRoot from "../src/index";
import Alert from "../src/alert.svelte";
import AspectRatio from "../src/aspect-ratio.svelte";
import Breadcrumb from "../src/breadcrumb.svelte";
import Card from "../src/card.svelte";
import ContextMenu from "../src/context-menu.svelte";
import Direction from "../src/direction.svelte";
import EmptyState from "../src/empty-state.svelte";
import ErrorState from "../src/error-state.svelte";
import IconButton from "../src/icon-button.svelte";
import Image from "../src/image.svelte";
import InputGroup from "../src/input-group.svelte";
import Item from "../src/item.svelte";
import Loader from "../src/loader.svelte";
import NativeSelect from "../src/native-select.svelte";
import Sheet from "../src/sheet.svelte";
import Sidebar from "../src/sidebar.svelte";
import SortableEngine from "../src/sortable-engine.svelte";
import Steps from "../src/steps.svelte";

const apps: Array<Record<string, never>> = [];

function mountSvelte(Component: unknown, props: Record<string, unknown> = {}): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Component as never, { target, props }) as never);
  flushSync();
  return target;
}

afterEach(async () => {
  vi.useRealTimers();
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

describe("Svelte framework parity components", () => {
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
      "Sidebar",
      "SortableEngine",
      "Steps",
    ] as const) {
      expect(SvelteRoot[key]).toBeDefined();
    }
  });

  it("Alert and AspectRatio render semantics and dismiss callback", () => {
    const onDismiss = vi.fn();
    const alertTarget = mountSvelte(Alert, {
      variant: "info",
      title: "Notice",
      description: "Saved",
      leading: "i",
      dismissible: true,
      onDismiss,
    });
    expect(alertTarget.textContent).toContain("Notice");
    alertTarget.querySelector<HTMLButtonElement>('[data-part="close"]')?.click();
    flushSync();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const ratioTarget = mountSvelte(AspectRatio, { ratio: 16 / 9 });
    expect(ratioTarget.querySelector('[data-slot="aspect-ratio"]')?.getAttribute("style")).toContain("aspect-ratio");
    const badRatio = mountSvelte(AspectRatio, { ratio: 0 });
    expect(badRatio.querySelector('[data-slot="aspect-ratio"]')?.hasAttribute("data-unusable-ratio")).toBe(true);
  });

  it("Breadcrumb, Card, and Direction render hierarchy and nav events", () => {
    const onNavigate = vi.fn();
    const bc = mountSvelte(Breadcrumb, {
      maxItems: 3,
      items: [
        { label: "Root", href: "/" },
        { label: "Sub", href: "/sub" },
        { label: "Deep", href: "/deep" },
        { label: "Current" },
      ],
      onNavigate,
    });
    expect(bc.querySelector('[data-part="ellipsis"]')).not.toBeNull();
    expect(bc.querySelector('[aria-current="page"]')?.textContent).toBe("Current");
    bc.querySelector("a")?.click();
    flushSync();
    expect(onNavigate).toHaveBeenCalledTimes(1);

    const card = mountSvelte(Card, { title: "Title", description: "Desc", action: "Edit", footer: "Foot" });
    expect(card.textContent).toContain("Title");
    expect(card.textContent).toContain("Edit");
    expect(card.textContent).toContain("Foot");

    const dir = mountSvelte(Direction, { direction: "rtl" });
    expect(dir.querySelector('[data-slot="direction"]')?.getAttribute("dir")).toBe("rtl");
  });

  it("ContextMenu opens via controller and triggers selection", () => {
    const controller: { api?: { openAt(x: number, y: number): void } } = {};
    const onSelect = vi.fn();
    mountSvelte(ContextMenu, {
      controller,
      label: "Ctx",
      items: [{ id: "rename", label: "Rename" }],
      onSelect,
    });
    expect(controller.api).toBeDefined();
    controller.api?.openAt(12, 24);
    flushSync();
    const item = document.body.querySelector<HTMLElement>('[role="menuitem"]');
    expect(item).not.toBeNull();
    item?.click();
    flushSync();
    expect(onSelect).toHaveBeenCalledWith("rename");
  });

  it("EmptyState, ErrorState, IconButton, and InputGroup handle actions", () => {
    const empty = mountSvelte(EmptyState, { title: "Empty", headingLevel: 4, action: "Add" });
    expect(empty.querySelector("h4")?.textContent).toBe("Empty");
    expect(empty.textContent).toContain("Add");

    const onRetry = vi.fn();
    const err = mountSvelte(ErrorState, { title: "Oops", retryLabel: "Retry", onRetry });
    expect(err.querySelector('[role="alert"]')).not.toBeNull();
    err.querySelector<HTMLButtonElement>('[data-part="retry"]')?.click();
    flushSync();
    expect(onRetry).toHaveBeenCalledTimes(1);

    const onClick = vi.fn();
    const ib = mountSvelte(IconButton, { label: "Close", active: true, onClick });
    const btn = ib.querySelector("button")!;
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    btn.click();
    flushSync();
    expect(onClick).toHaveBeenCalledTimes(1);

    const onButtonClick = vi.fn();
    const ig = mountSvelte(InputGroup, { addonStart: "@", addonEnd: ".org", buttonLabel: "Verify", onButtonClick });
    expect(ig.textContent).toContain("@");
    ig.querySelector("button")?.click();
    flushSync();
    expect(onButtonClick).toHaveBeenCalledTimes(1);
  });

  it("Image, Item, Loader, and NativeSelect exercise DOM bindings and events", () => {
    const onStatusChange = vi.fn();
    const imgTarget = mountSvelte(Image, {
      src: "https://example.com/pic.png",
      alt: "Pic",
      fallback: "Fallback",
      onStatusChange,
    });
    imgTarget.querySelector("img")?.dispatchEvent(new Event("error"));
    flushSync();
    expect(onStatusChange).toHaveBeenCalledWith("error");
    expect(imgTarget.querySelector('[data-part="fallback"]')?.textContent).toBe("Fallback");

    const flatItem = mountSvelte(Item, { title: "Plain" });
    expect(flatItem.querySelector('[data-part="swipe-row"]')).toBeNull();
    const swipeItem = mountSvelte(Item, { title: "Swipe", actionsEnd: "Archive" });
    expect(swipeItem.querySelector('[data-part="swipe-row"]')).not.toBeNull();

    vi.useFakeTimers();
    const onVisibleChange = vi.fn();
    const loaderTarget = mountSvelte(Loader, {
      loading: true,
      delay: 80,
      label: "Loading",
      onVisibleChange,
    });
    const root = loaderTarget.querySelector('[data-slot="loader"]');
    expect(root?.getAttribute("data-state")).toBe("waiting");
    vi.advanceTimersByTime(80);
    flushSync();
    expect(root?.getAttribute("data-visible")).toBe("");
    expect(onVisibleChange).toHaveBeenCalledWith(true);

    const onChange = vi.fn();
    const ns = mountSvelte(NativeSelect, {
      label: "City",
      placeholder: "Pick",
      options: [
        { value: "nyc", label: "NYC" },
        { value: "sf", label: "SF" },
      ],
      onChange,
    });
    const select = ns.querySelector("select")!;
    expect(select.querySelectorAll("option")).toHaveLength(3);
    select.value = "sf";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(onChange).toHaveBeenCalledWith("sf");
  });

  it("Sheet, Sidebar, SortableEngine, and Steps mount, bind, and handle actions", () => {
    const onDismiss = vi.fn();
    mountSvelte(Sheet, { open: true, label: "Details", onDismiss });
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    dialog?.querySelector<HTMLButtonElement>('[data-part="close"]')?.click();
    flushSync();
    expect(onDismiss).toHaveBeenCalledWith("close-press");

    const sidebar = mountSvelte(Sidebar, { defaultOpen: false, label: "Side nav" });
    expect(sidebar.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state")).toBe("collapsed");

    const controller: { api?: { order(): string[] } } = {};
    const sortable = mountSvelte(SortableEngine, {
      items: ["x", "y"],
      handle: true,
      label: "Reorder",
      controller,
    });
    expect(controller.api?.order()).toEqual(["x", "y"]);
    expect(sortable.querySelectorAll('[data-part="handle"]')).toHaveLength(2);

    const onSelect = vi.fn();
    const steps = mountSvelte(Steps, {
      current: "b",
      items: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
      onSelect,
    });
    const stepButtons = steps.querySelectorAll("button");
    expect(stepButtons).toHaveLength(2);
    stepButtons[0]?.click();
    flushSync();
    expect(onSelect).toHaveBeenCalledWith("a");
  });
});

// Behavior tests for Svelte components, with real mounts, ARIA checks, and
// pointer/keyboard interactions.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import Avatar from "../src/avatar.svelte";
import Carousel from "../src/carousel.svelte";
import Collapsible from "../src/collapsible.svelte";
import Command from "../src/command.svelte";
import Drawer from "../src/drawer.svelte";
import ImageCropper from "../src/image-cropper.svelte";
import Listbox from "../src/listbox.svelte";
import MentionMenu from "../src/mention-menu.svelte";
import Resizable from "../src/resizable.svelte";
import ScrollArea from "../src/scroll-area.svelte";
import SegmentedControl from "../src/segmented-control.svelte";
import Separator from "../src/separator.svelte";
import Textarea from "../src/textarea.svelte";
import Timeline from "../src/timeline.svelte";
import ToggleGroup from "../src/toggle-group.svelte";
import Toggle from "../src/toggle.svelte";
import ToolbarItem from "../src/toolbar-item.svelte";
import Tooltip from "../src/tooltip.svelte";
import TriggerMenu from "../src/trigger-menu.svelte";

const apps: Array<Record<string, never>> = [];

function mountSvelte(Component: unknown, props: Record<string, unknown> = {}): HTMLDivElement {
  const target = document.createElement("div");
  document.body.append(target);
  apps.push(mount(Component as never, { target, props }) as never);
  flushSync();
  return target;
}

afterEach(async () => {
  for (const app of apps.splice(0)) {
    await unmount(app as never);
  }
  flushSync();
  document.body.innerHTML = "";
});

describe("Svelte missing components behavioral suite", () => {
  it("Avatar shows fallback initials when image source is omitted", () => {
    const target = mountSvelte(Avatar, { name: "Ada Lovelace" });
    expect(target.textContent).toContain("AL");
  });

  it("Separator exposes semantic role and decorative mode", () => {
    const target = mountSvelte(Separator, { orientation: "vertical", label: "Divider" });
    const el = target.querySelector('[data-slot="separator"]');
    expect(el?.getAttribute("role")).toBe("separator");
    expect(el?.getAttribute("aria-orientation")).toBe("vertical");
    const dec = mountSvelte(Separator, { decorative: true });
    expect(dec.querySelector('[data-slot="separator"]')?.getAttribute("role")).toBe("none");
  });

  it("Toggle and ToggleGroup toggle aria-pressed and emit changes", () => {
    const onPressed = vi.fn();
    const single = mountSvelte(Toggle, { label: "Mute", onChange: onPressed });
    const btn = single.querySelector("button")!;
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    btn.click();
    flushSync();
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(onPressed).toHaveBeenCalledWith(true, expect.objectContaining({ reason: expect.any(String) }));

    const onGroup = vi.fn();
    const group = mountSvelte(ToggleGroup, {
      type: "multiple",
      defaultValue: ["a"],
      items: [
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ],
      onChange: onGroup,
    });
    const btns = [...group.querySelectorAll("button")];
    btns[1]?.click();
    flushSync();
    expect(btns[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(onGroup).toHaveBeenLastCalledWith(["a", "b"], expect.objectContaining({ reason: expect.any(String) }));
  });

  it("SegmentedControl switches radio selection on ArrowRight", () => {
    const onChange = vi.fn();
    const target = mountSvelte(SegmentedControl, {
      label: "Mode",
      defaultValue: "list",
      items: [
        { value: "list", label: "List" },
        { value: "grid", label: "Grid" },
      ],
      onChange,
    });
    const radios = [...target.querySelectorAll<HTMLElement>('[role="radio"]')];
    radios[0]?.focus();
    radios[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    flushSync();
    expect(radios[1]?.getAttribute("aria-checked")).toBe("true");
    expect(onChange).toHaveBeenCalledWith(
      "grid",
      expect.objectContaining({ reason: "list-navigation" }),
    );
  });

  it("Collapsible toggles panel visibility when trigger is clicked", () => {
    const onOpenChange = vi.fn();
    const target = mountSvelte(Collapsible, { label: "Details", onOpenChange });
    const trigger = target.querySelector("button")!;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.click();
    flushSync();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it("Textarea updates count and clears value via clear button", () => {
    const onChange = vi.fn();
    const target = mountSvelte(Textarea, {
      label: "Summary",
      defaultValue: "hello",
      maxLength: 40,
      showCount: true,
      clearable: true,
      onChange,
    });
    const area = target.querySelector("textarea") as HTMLTextAreaElement;
    expect(area.value).toBe("hello");
    expect(target.textContent).toContain("5 / 40");
    target.querySelector<HTMLButtonElement>("[data-clear]")?.click();
    flushSync();
    expect(area.value).toBe("");
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("Listbox selects an option on click", () => {
    const onChange = vi.fn();
    const target = mountSvelte(Listbox, {
      label: "Fruits",
      options: [
        { value: "apple", label: "Apple" },
        { value: "pear", label: "Pear" },
      ],
      onChange,
    });
    const opts = [...target.querySelectorAll<HTMLElement>('[role="option"]')];
    opts[1]?.click();
    flushSync();
    expect(opts[1]?.getAttribute("aria-selected")).toBe("true");
    expect(onChange).toHaveBeenCalledWith("pear", expect.objectContaining({ reason: "item-press" }));
  });

  it("Carousel, Timeline, ScrollArea, Resizable, ImageCropper render structured ARIA parts", () => {
    const carousel = mountSvelte(Carousel, { label: "Gallery", slideCount: 3, defaultIndex: 0 });
    expect(carousel.querySelector('[role="region"]')?.getAttribute("aria-roledescription")).toBe("carousel");
    const nextBtn = carousel.querySelector<HTMLButtonElement>('[data-action="next"]');
    nextBtn?.click();
    flushSync();
    const described = mountSvelte(Carousel, { label: "Slides", children: ["One", "Two"] });
    expect([...described.querySelectorAll('[data-part="slide"], [aria-roledescription="slide"]')].map((slide) => slide.textContent)).toEqual(["One", "Two"]);

    const timeline = mountSvelte(Timeline, {
      label: "History",
      items: [{ id: "1", title: "Created", description: "Initial commit" }],
    });
    expect(timeline.textContent).toContain("Created");

    const scrollArea = mountSvelte(ScrollArea, { label: "Feed" });
    expect(scrollArea.querySelector('[data-slot="scroll-area"]')).not.toBeNull();

    const resizable = mountSvelte(Resizable, {
      label: "Panes",
      panels: [
        { id: "left", defaultSize: 50 },
        { id: "right", defaultSize: 50 },
      ],
    });
    expect(resizable.querySelectorAll('[role="separator"]').length).toBe(1);

    const cropper = mountSvelte(ImageCropper, {
      label: "Crop avatar",
      src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    });
    expect(cropper.querySelector('[data-slot="image-cropper"]')).not.toBeNull();
  });

  it("Command, MentionMenu, TriggerMenu, Drawer, Tooltip, and ToolbarItem mount and expose semantics", () => {
    const cmd = mountSvelte(Command, {
      open: true,
      label: "Actions",
      groups: [{ id: "g", label: "General", items: [{ id: "new", label: "New File" }] }],
    });
    expect(cmd.textContent || document.body.textContent).toContain("New File");

    const mention = mountSvelte(MentionMenu, {
      label: "Note",
      items: [{ id: "alice", label: "Alice" }],
    });
    expect(mention.querySelector("textarea, input, [data-slot='mention-menu']")).not.toBeNull();

    const triggerMenu = mountSvelte(TriggerMenu, {
      triggerLabel: "Options",
      items: [{ id: "edit", label: "Edit" }],
    });
    const tmBtn = triggerMenu.querySelector("button")!;
    tmBtn.click();
    flushSync();
    expect(document.body.textContent).toContain("Edit");

    mountSvelte(Drawer, { open: true, label: "Nav drawer" });
    const drawer = document.body.querySelector('[data-slot="drawer-content"][role="dialog"]');
    expect(drawer).not.toBeNull();
    expect(drawer?.textContent).toContain("Nav drawer");

    const anchor = document.createElement("button");
    document.body.append(anchor);
    mountSvelte(Tooltip, { open: true, label: "Helpful tip", anchor: () => anchor });
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain("Helpful tip");

    const itemTarget = mountSvelte(ToolbarItem, {
      item: { value: "bold", kind: "button", label: "Bold" },
      partOf: (_name: string, scope: string) => ({
        tag: "button",
        attrs: { type: "button", "data-value": scope },
        on: {},
      }),
    });
    expect(itemTarget.querySelector('button[data-value="bold"]')?.textContent).toContain("Bold");
  });
});

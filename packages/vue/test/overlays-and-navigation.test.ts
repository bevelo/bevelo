// Behavioral tests for Vue overlays, menus, and navigation widgets:
// Accordion, AlertDialog, Autocomplete, Command, DialogSurface (dialog-view),
// Drawer, Listbox, MentionMenu, NavigationMenu, Tabs, Toolbar, Tooltip,
// ContextMenuRoot (context-menu-parts), and SheetRoot (sheet-parts).

import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defineComponent, h, nextTick } from "vue";
import { Accordion } from "../src/accordion";
import { AlertDialog } from "../src/alert-dialog";
import { Autocomplete } from "../src/autocomplete";
import { Command } from "../src/command";
import { ContextMenuAnchor, ContextMenuRoot } from "../src/context-menu-parts";
import { DialogSurface } from "../src/dialog-view";
import { Drawer } from "../src/drawer";
import { Listbox } from "../src/listbox";
import { MentionMenu } from "../src/mention-menu";
import { NavigationMenu } from "../src/navigation-menu";
import { SheetBody, SheetRoot } from "../src/sheet-parts";
import { Tabs } from "../src/tabs";
import { Toolbar } from "../src/toolbar";
import { Tooltip } from "../src/tooltip";

afterEach(() => {
  document.body.innerHTML = "";
});

function mountVue(
  component: unknown,
  options: { props?: Record<string, unknown>; attachTo?: Element } = {},
) {
  return mount(
    defineComponent({
      setup: () => () => h(component as never, options.props as never),
    }),
    options.attachTo === undefined ? undefined : { attachTo: options.attachTo },
  );
}

describe("Vue overlays, menus, and navigation", () => {
  it("Accordion expands an item on click and Tabs switches selected tab", async () => {
    const acc = mountVue(Accordion, {
      props: {
        items: [
          { value: "a", label: "First", content: "Body 1" },
          { value: "b", label: "Second", content: "Body 2" },
        ],
      },
    });
    const trigger = acc.element.querySelector("button")!;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.click();
    await nextTick();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    acc.unmount();

    const onTab = vi.fn();
    const tabs = mountVue(Tabs, {
      props: {
        defaultValue: "one",
        items: [
          { value: "one", label: "One", content: "Panel 1" },
          { value: "two", label: "Two", content: "Panel 2" },
        ],
        onChange: onTab,
      },
    });
    const tabEls = tabs.element.querySelectorAll('[role="tab"]');
    (tabEls[1] as HTMLElement | undefined)?.click();
    await nextTick();
    expect(tabEls[1]?.getAttribute("aria-selected")).toBe("true");
    expect(onTab).toHaveBeenCalledWith("two");
    tabs.unmount();
  });

  it("Listbox selects option on click and NavigationMenu renders nav items", async () => {
    const onSelect = vi.fn();
    const lb = mountVue(Listbox, {
      props: {
        label: "Choices",
        options: [
          { value: "x", label: "X" },
          { value: "y", label: "Y" },
        ],
        onChange: onSelect,
      },
    });
    (lb.element.querySelectorAll('[role="option"]')[1] as HTMLElement | undefined)?.click();
    await nextTick();
    expect(onSelect).toHaveBeenCalledWith("y");
    lb.unmount();

    const nav = mountVue(NavigationMenu, {
      props: { items: [{ id: "docs", label: "Docs", content: "Guides" }] },
    });
    expect(nav.element.textContent).toContain("Docs");
    nav.unmount();
  });

  it("Toolbar renders items and Autocomplete / Command / MentionMenu / Tooltip / Drawer / AlertDialog / DialogSurface / SheetParts / ContextMenuParts mount cleanly", async () => {
    const tb = mountVue(Toolbar, {
      props: {
        label: "Formatting",
        items: [
          { value: "bold", label: "Bold" },
          { value: "italic", label: "Italic" },
        ],
      },
    });
    expect(tb.element.getAttribute("role")).toBe("toolbar");
    tb.unmount();

    const ac = mountVue(Autocomplete, {
      props: { label: "Search", options: [{ value: "v", label: "Vue" }] },
    });
    expect(ac.element.querySelector("input")).not.toBeNull();
    ac.unmount();

    const cmd = mountVue(Command, {
      attachTo: document.body,
      props: {
        open: true,
        label: "Cmd",
        groups: [{ id: "g", label: "Main", items: [{ id: "run", label: "Run" }] }],
      },
    });
    await nextTick();
    expect(document.body.textContent).toContain("Run");
    cmd.unmount();

    const mention = mountVue(MentionMenu, {
      props: { label: "Compose", items: [{ id: "m1", label: "Maya" }] },
    });
    expect(mention.element.querySelector("textarea, input")).not.toBeNull();
    mention.unmount();

    const alert = mountVue(AlertDialog, {
      attachTo: document.body,
      props: { open: true, label: "Confirm", description: "Proceed?", confirmLabel: "Yes" },
    });
    await nextTick();
    expect(document.body.querySelector('[role="alertdialog"]')).not.toBeNull();
    alert.unmount();

    const drawer = mountVue(Drawer, {
      attachTo: document.body,
      props: { open: true, label: "Drawer" },
    });
    await nextTick();
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    drawer.unmount();

    const onConfirm = vi.fn();
    const surface = mountVue(DialogSurface, {
      attachTo: document.body,
      props: { alert: true, open: true, label: "Surface", confirmLabel: "Ok", onConfirm },
    });
    await nextTick();
    expect(document.body.querySelector('[role="alertdialog"]')).not.toBeNull();
    surface.unmount();

    const anchor = document.createElement("button");
    document.body.append(anchor);
    const tip = mountVue(Tooltip, {
      attachTo: document.body,
      props: { open: true, label: "Tip text", anchor: () => anchor },
    });
    await nextTick();
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain("Tip text");
    anchor.remove();
    tip.unmount();

    const SheetHost = defineComponent({
      render: () =>
        h(SheetRoot as never, { open: true, label: "Sheet" }, {
          default: () => h(SheetBody as never, {}, () => "Sheet body"),
        }),
    });
    const sheet = mount(SheetHost, { attachTo: document.body });
    await nextTick();
    expect(document.body.textContent).toContain("Sheet body");
    sheet.unmount();

    const CtxHost = defineComponent({
      render: () =>
        h(ContextMenuRoot as never, {}, {
          default: () => h(ContextMenuAnchor as never, {}, () => "Right click"),
        }),
    });
    const ctx = mount(CtxHost);
    expect(ctx.element.textContent).toContain("Right click");
    ctx.unmount();
  });
});

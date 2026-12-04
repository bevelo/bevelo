// A compound part works wherever it sits below its root, including inside the
// host's own components: the parts read the root's context instead of the root
// reading its children.

import { act } from "react";
import type { ComponentProps, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "../src/dialog";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../src/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "../src/tooltip";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../src/menu";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../src/alert-dialog";
import { Drawer, DrawerContent, DrawerTitle, DrawerTrigger } from "../src/drawer";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "../src/hover-card";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "../src/tabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;
let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  unmount = undefined;
  container?.remove();
  container = undefined;
  document.body.innerHTML = "";
});

async function render(node: ReactNode): Promise<HTMLDivElement> {
  container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(node);
  });
  unmount = () => act(() => root.unmount());
  return container;
}

async function click(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function only<T extends Element>(selector: string): T {
  const found = document.querySelectorAll<T>(selector);
  expect(found.length).toBe(1);
  return found[0] as T;
}

describe("wrapped dialog parts", () => {
  function MyContent(props: ComponentProps<typeof DialogContent>) {
    return <DialogContent {...props} />;
  }
  function MyTitle(props: ComponentProps<typeof DialogTitle>) {
    return <DialogTitle {...props} />;
  }
  function MyDescription(props: ComponentProps<typeof DialogDescription>) {
    return <DialogDescription {...props} />;
  }
  function MyBackdrop(props: ComponentProps<typeof DialogBackdrop>) {
    return <DialogBackdrop {...props} />;
  }

  it("opens a wrapped content and names it by a wrapped title", async () => {
    await render(
      <Dialog>
        <DialogTrigger>
          <button data-trigger="">Open</button>
        </DialogTrigger>
        <MyBackdrop className="scrim" />
        <MyContent>
          <header>
            <MyTitle>Rename file</MyTitle>
          </header>
          <MyDescription>Pick a new name.</MyDescription>
          <DialogClose>Done</DialogClose>
        </MyContent>
      </Dialog>,
    );
    await click(only("[data-trigger]"));
    const panel = only<HTMLElement>('[role="dialog"]');
    expect(panel.getAttribute("data-state")).toBe("open");
    const title = only<HTMLElement>('[data-part="title"]');
    expect(panel.getAttribute("aria-labelledby")).toBe(title.id);
    expect(panel.hasAttribute("aria-label")).toBe(false);
    const description = only<HTMLElement>('[data-part="description"]');
    expect(panel.getAttribute("aria-describedby")).toBe(description.id);
    expect(only('[data-slot="dialog-backdrop"]').classList.contains("scrim")).toBe(true);

    await click(only('[data-part="close"]'));
    expect(panel.getAttribute("data-state")).toBe("closed");
  });

  it("falls back to the panel's own name when no title is rendered", async () => {
    await render(
      <Dialog defaultOpen>
        <MyContent>
          <p>Body</p>
        </MyContent>
      </Dialog>,
    );
    const panel = only<HTMLElement>('[role="dialog"]');
    expect(panel.getAttribute("aria-label")).toBe("Dialog");
    expect(panel.hasAttribute("aria-labelledby")).toBe(false);
  });
});

describe("wrapped popover parts", () => {
  function MyContent(props: ComponentProps<typeof PopoverContent>) {
    return <PopoverContent {...props} />;
  }

  it("opens a wrapped content against the trigger and closes it", async () => {
    await render(
      <Popover>
        <PopoverTrigger>
          <button data-trigger="">Open</button>
        </PopoverTrigger>
        <div>
          <MyContent label="Filters">
            <PopoverClose>Done</PopoverClose>
          </MyContent>
        </div>
      </Popover>,
    );
    const trigger = only<HTMLElement>("[data-trigger]");
    await click(trigger);
    const panel = document.getElementById(trigger.getAttribute("aria-controls") ?? "");
    expect(panel?.getAttribute("data-state")).toBe("open");
    expect(panel?.getAttribute("aria-label")).toBe("Filters");
    await click(only('[data-part="close"]'));
    expect(panel?.getAttribute("data-state")).toBe("closed");
  });
});

describe("wrapped tooltip parts", () => {
  function MyContent(props: ComponentProps<typeof TooltipContent>) {
    return <TooltipContent {...props} />;
  }

  it("renders a wrapped content as the bubble that describes the trigger", async () => {
    await render(
      <Tooltip defaultOpen>
        <TooltipTrigger>
          <button data-trigger="">Save</button>
        </TooltipTrigger>
        <MyContent>Save the file</MyContent>
      </Tooltip>,
    );
    const bubble = only<HTMLElement>('[role="tooltip"]');
    expect(bubble.textContent).toContain("Save the file");
    expect(only("[data-trigger]").getAttribute("aria-describedby")).toBe(bubble.id);
  });
});

describe("wrapped menu parts", () => {
  function MyContent(props: ComponentProps<typeof MenuContent>) {
    return <MenuContent {...props} />;
  }

  it("reads the items of a wrapped content and reports the chosen one", async () => {
    const chosen: string[] = [];
    const items = ["cut", "copy"];
    await render(
      <Menu onAction={(value) => chosen.push(value)}>
        <MenuTrigger>Edit</MenuTrigger>
        <MyContent>
          {items.map((value) => (
            <MenuItem key={value} value={value}>
              {value}
            </MenuItem>
          ))}
          {items.map((value) => (
            <MenuSeparator key={"sep-" + value} />
          ))}
          <MenuItem value="paste">paste</MenuItem>
        </MyContent>
      </Menu>,
    );
    await click(only('[aria-haspopup="menu"]'));
    const menu = only<HTMLElement>('[role="menu"]');
    expect(menu.getAttribute("data-state")).toBe("open");
    const rows = Array.from(menu.querySelectorAll('[role="menuitem"]'));
    expect(rows.map((row) => row.textContent)).toEqual(["cut", "copy", "paste"]);
    await click(rows[1] as Element);
    expect(chosen).toEqual(["copy"]);
  });
});

describe("wrapped alert dialog parts", () => {
  function MyContent(props: ComponentProps<typeof AlertDialogContent>) {
    return <AlertDialogContent {...props} />;
  }
  function MyTrigger(props: ComponentProps<typeof AlertDialogTrigger>) {
    return <AlertDialogTrigger {...props} />;
  }
  function MyTitle(props: ComponentProps<typeof AlertDialogTitle>) {
    return <AlertDialogTitle {...props} />;
  }

  it("treats wrapped parts as parts, not as the panel's content", async () => {
    await render(
      <AlertDialog>
        <MyTrigger>Delete</MyTrigger>
        <AlertDialogBackdrop className="scrim" />
        <MyContent>
          <MyTitle>Delete the project?</MyTitle>
          <AlertDialogClose>Cancel</AlertDialogClose>
        </MyContent>
      </AlertDialog>,
    );
    const trigger = only<HTMLElement>('[aria-haspopup="dialog"]');
    expect(trigger.closest('[role="dialog"], [role="alertdialog"]')).toBeNull();
    await click(trigger);
    const panel = only<HTMLElement>('[role="alertdialog"]');
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.getAttribute("aria-labelledby")).toBe(only('[data-part="title"]').id);
    expect(only('[data-slot="alert-dialog-backdrop"]').classList.contains("scrim")).toBe(true);
    await click(only('[data-part="close"]'));
    expect(panel.getAttribute("data-state")).toBe("closed");
  });

  it("renders the whole alert dialog when the children are no parts", async () => {
    await render(
      <AlertDialog defaultOpen label="Delete?">
        <strong>It cannot be undone.</strong>
      </AlertDialog>,
    );
    const panel = only<HTMLElement>('[role="alertdialog"]');
    expect(panel.textContent).toContain("It cannot be undone.");
    expect(panel.querySelector('[data-part="confirm"]')).not.toBeNull();
  });
});

describe("wrapped drawer parts", () => {
  function MyContent(props: ComponentProps<typeof DrawerContent>) {
    return <DrawerContent {...props} />;
  }
  function MyTitle(props: ComponentProps<typeof DrawerTitle>) {
    return <DrawerTitle {...props} />;
  }

  it("opens a wrapped content and labels it by a wrapped title", async () => {
    await render(
      <Drawer>
        <DrawerTrigger>Filters</DrawerTrigger>
        <MyContent>
          <MyTitle>Filters</MyTitle>
        </MyContent>
      </Drawer>,
    );
    await click(only('[aria-haspopup="dialog"]'));
    const panel = only<HTMLElement>('[data-slot="drawer-content"]');
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.getAttribute("aria-labelledby")).toBe(only('[data-part="title"]').id);
  });
});

describe("wrapped hover card parts", () => {
  function MyContent(props: ComponentProps<typeof HoverCardContent>) {
    return <HoverCardContent {...props} />;
  }

  it("renders a wrapped content as the card", async () => {
    await render(
      <HoverCard defaultOpen>
        <HoverCardTrigger href="#ada">Ada</HoverCardTrigger>
        <MyContent className="card">Mathematician</MyContent>
      </HoverCard>,
    );
    const card = only<HTMLElement>('[data-slot="hover-card-content"]');
    expect(card.textContent).toBe("Mathematician");
    expect(card.classList.contains("card")).toBe(true);
    expect(only("a[href='#ada']").textContent).toBe("Ada");
  });
});

describe("wrapped tabs parts", () => {
  function MyList(props: ComponentProps<typeof TabsList>) {
    return <TabsList {...props} />;
  }
  function MyIndicator() {
    return <TabsIndicator />;
  }

  it("reads the tabs through a wrapped list and renders a wrapped indicator", async () => {
    await render(
      <Tabs defaultValue="b">
        <MyList>
          <TabsTab value="a">A</TabsTab>
          <TabsTab value="b">B</TabsTab>
          <MyIndicator />
        </MyList>
        <TabsPanel value="a">Panel A</TabsPanel>
        <TabsPanel value="b">Panel B</TabsPanel>
      </Tabs>,
    );
    const tabs = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]'));
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(only('[data-slot="tabs-indicator"]')).toBeTruthy();
    await click(tabs[0] as Element);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
  });
});

// The inline TriggerMenu: typing a trigger character in the host's input opens
// a filtered list, choosing an item replaces the typed query with its label,
// async items report loading, and the controller inserts text.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuList,
  TriggerMenuSeparator,
  TriggerMenuStatus,
  createTriggerMenuController,
  textFieldAdapter,
  type TriggerMenuDataItem,
} from "../src/trigger-menu";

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

const people: TriggerMenuDataItem[] = [
  { value: "ada", label: "Ada" },
  { value: "alan", label: "Alan" },
  { value: "grace", label: "Grace" },
];

function type(target: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(target, text);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

const input = (root: ParentNode) => root.querySelector<HTMLInputElement>("input") as HTMLInputElement;
const optionTexts = (root: ParentNode) => [...root.querySelectorAll('[role="option"]')].map((el) => el.textContent);

function Mention(props: Record<string, unknown>) {
  return (
    <TriggerMenu triggers={[{ char: "@", items: people }]} {...props}>
      <TriggerMenuInput aria-label="Task" />
      <TriggerMenuContent>
        <TriggerMenuStatus>{(s) => `${s.status}:${s.count}:${s.query}`}</TriggerMenuStatus>
        <TriggerMenuEmpty>{(s) => (s.empty ? `No match for ${s.query}` : null)}</TriggerMenuEmpty>
        <TriggerMenuGroup>
          <TriggerMenuGroupLabel>People</TriggerMenuGroupLabel>
          <TriggerMenuList>
            {(state) =>
              (state.items as TriggerMenuDataItem[]).map((item) => (
                <TriggerMenuItem key={item.value} value={item.value} label={item.label} disabled={item.value === "grace"}>
                  <TriggerMenuItemIcon mirror>@</TriggerMenuItemIcon>
                  {item.label}
                </TriggerMenuItem>
              ))
            }
          </TriggerMenuList>
        </TriggerMenuGroup>
        <TriggerMenuSeparator />
        <TriggerMenuHint>Enter to pick</TriggerMenuHint>
      </TriggerMenuContent>
    </TriggerMenu>
  );
}

describe("inline TriggerMenu", () => {
  it("opens on the trigger character and filters by the typed query", () => {
    const onQueryChange = vi.fn();
    const view = render(<Mention onQueryChange={onQueryChange} />);
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
    type(input(view.container), "ping @a");
    expect(onQueryChange).toHaveBeenLastCalledWith("a", { trigger: "@" });
    expect(optionTexts(view.container)).toEqual(["@Ada", "@Alan", "@Grace"]);
    type(input(view.container), "ping @al");
    expect(optionTexts(view.container)).toEqual(["@Alan"]);
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("idle:1:al");
    expect(view.container.querySelector('[data-part="icon"]')?.hasAttribute("data-mirror")).toBe(true);
    expect(view.container.querySelector('[data-part="hint"]')?.textContent).toBe("Enter to pick");
  });

  it("stays closed when the trigger is mid-word and closes when the query has a space", () => {
    const view = render(<Mention />);
    type(input(view.container), "mail@a");
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
    type(input(view.container), "@ada");
    expect(view.container.querySelector('[role="listbox"]')).not.toBeNull();
    type(input(view.container), "@ada x");
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("shows an empty message when nothing matches", () => {
    const view = render(<Mention />);
    type(input(view.container), "@zz");
    expect(view.container.querySelector('[data-part="empty"]')?.textContent).toBe("No match for zz");
  });

  it("replaces the query with the chosen label and reports the value", () => {
    const onSelect = vi.fn();
    const view = render(<Mention onSelect={onSelect} />);
    type(input(view.container), "ping @al");
    const alan = [...view.container.querySelectorAll('[role="option"]')][0] as HTMLElement;
    click(alan);
    expect(onSelect).toHaveBeenCalledWith("alan");
    expect(input(view.container).value).toBe("ping Alan ");
    expect(view.container.querySelector('[role="listbox"]')).toBeNull();
  });

  it("passes insert details to a two-argument onSelect and ignores disabled items", () => {
    const onSelect = vi.fn((_value: string, _details: { insert: (text: string) => void }) => {});
    const view = render(<Mention onSelect={onSelect} />);
    type(input(view.container), "@");
    const grace = [...view.container.querySelectorAll<HTMLElement>('[role="option"]')].find((el) => el.textContent === "@Grace") as HTMLElement;
    expect(grace.getAttribute("aria-disabled")).toBe("true");
    click(grace);
    expect(onSelect).not.toHaveBeenCalled();
    const ada = [...view.container.querySelectorAll<HTMLElement>('[role="option"]')][0] as HTMLElement;
    click(ada);
    expect(onSelect).toHaveBeenCalledWith("ada", expect.objectContaining({ insert: expect.any(Function) }));
  });

  it("loads async items, reporting loading and then the results", async () => {
    let resolve: ((items: TriggerMenuDataItem[]) => void) | undefined;
    const load = vi.fn(
      (_query: string) =>
        new Promise<TriggerMenuDataItem[]>((done) => {
          resolve = done;
        }),
    );
    const view = render(<Mention triggers={[{ char: "/", items: load }]} />);
    type(input(view.container), "/he");
    expect(load).toHaveBeenCalledWith("he", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("loading:0:he");
    await act(async () => {
      resolve?.([{ value: "help", label: "help" }]);
    });
    expect(optionTexts(view.container)).toEqual(["@help"]);
  });

  it("reports an async failure", async () => {
    const view = render(<Mention triggers={[{ char: "/", items: () => Promise.reject(new Error("x")) }]} />);
    await act(async () => {
      type(input(view.container), "/a");
    });
    expect(view.container.querySelector('[role="status"]')?.textContent).toBe("error:0:a");
  });

  it("inserts, opens and closes through its controller", () => {
    const controller = createTriggerMenuController();
    const view = render(<Mention controller={controller} />);
    act(() => controller.open());
    expect(controller.isOpen()).toBe(true);
    act(() => controller.toggle());
    expect(controller.isOpen()).toBe(false);
    act(() => controller.focus());
    expect(document.activeElement).toBe(input(view.container));
    act(() => controller.insert("hi "));
    expect(input(view.container).value).toBe("hi ");
    act(() => controller.close());
    expect(controller.isOpen()).toBe(false);
  });

  it("works through a text field adapter", () => {
    const field = document.createElement("textarea");
    document.body.append(field);
    const adapter = textFieldAdapter(field);
    const view = render(
      <TriggerMenu editor={adapter} triggers={[{ char: "#", items: ["bug", "feature"] }]}>
        <TriggerMenuContent>
          <TriggerMenuList>
            {(state) => (state.items as TriggerMenuDataItem[]).map((item) => <TriggerMenuItem key={item.value} value={item.value}>{item.value}</TriggerMenuItem>)}
          </TriggerMenuList>
        </TriggerMenuContent>
      </TriggerMenu>,
    );
    act(() => {
      field.value = "fix #b";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(optionTexts(view.container)).toEqual(["bug"]);
    click(view.container.querySelector('[role="option"]') as HTMLElement);
    expect(field.value).toBe("fix bug ");
    expect(adapter.getText()).toBe("fix bug ");
    expect(adapter.getCaret()).toBe(8);
  });
});

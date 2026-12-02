// The compatibility suite: reference-style host code, the same result on ui-kit.
//
// A host written against the reference kit's React surface writes `onClick`,
// a `render` prop when it wants the element, `usePrimitive` + `usePart` when it
// wants the whole component, and compound `Menu` parts when it wants a panel.
// Each test below is one of those idioms, asserted against the DOM and the
// behaviour the generated wrapper produces - not against a second copy of the
// reference API. The contract is docs/specs/react-parity.md.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { flush } from "@bevelo/core";
import { buttonPrimitive } from "@bevelo/core/primitives/button";
import { Button } from "@bevelo/react/button";
import { Switch } from "@bevelo/react/switch";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@bevelo/react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@bevelo/react";
import { mergeProps } from "@bevelo/react/primitive";
import { usePart, usePrimitive } from "@bevelo/react/headless";
import { accessibleName, accessibleRole, checkAria } from "@bevelo/testing";
import { UiButtonElement, UiSwitchElement } from "@bevelo/web";
import { settingsRow } from "../../../examples/src/compat/settings-row";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The render-prop test clicks a real anchor, whose href jsdom would try to
// navigate (and log "not implemented"). Prevent the default in the capture
// phase: the kit's own listener still runs on the way up, the page stays put.
document.addEventListener(
  "click",
  (event) => {
    if (event.target instanceof Element && event.target.closest("a[href]")) {
      event.preventDefault();
    }
  },
  true,
);

// ---------------------------------------------------------------------------
// Rendering helpers: the same shape the adapter's own tests use.
// ---------------------------------------------------------------------------


/** Settles the microtask work the adapter does after a commit. */
async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function render(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return {
    container: host,
    async rerender(next: ReactNode) {
      await act(async () => {
        root.render(next);
      });
      await settle();
    },
    unmount() {
      act(() => root.unmount());
      host.remove();
    },
  };
}

/** A real pointer press, awaited until the kit has flushed. */
async function click(element: Element): Promise<void> {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await settle();
}

/** A real key press, awaited until the kit has flushed. */
async function pressKey(element: Element, key: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  await act(async () => {
    element.dispatchEvent(event);
  });
  await settle();
  return event;
}

/** The kit's portal root outlives body.innerHTML; empty it between tests. */
afterEach(() => {
  for (const root of document.querySelectorAll<HTMLElement>("[data-ui-layer-root]")) {
    root.replaceChildren();
    root.remove();
  }
  document.body.innerHTML = "";
});

// ---------------------------------------------------------------------------
// 1. onClick is the canonical React name, and it reports how the press arrived.
// ---------------------------------------------------------------------------

describe("reference idiom: <Button label onClick>", () => {
  it("calls onClick with (event, details) for a pointer press and a key press", async () => {
    const presses: { source: string; type: string | undefined }[] = [];
    const view = render(
      <Button
        label="Save"
        onClick={(event, details) => {
          presses.push({ source: details.source, type: event?.type });
        }}
      />,
    );
    const element = view.container.querySelector("button");
    if (!element) {
      throw new Error("Button rendered no <button>");
    }
    // The generated wrapper's DOM contract, unchanged by the alias.
    expect(accessibleRole(element)).toBe("button");
    expect(accessibleName(element)).toBe("Save");
    expect(element.getAttribute("type")).toBe("button");
    expect(element.getAttribute("data-state")).toBe("idle");
    expect(element.hasAttribute("aria-busy")).toBe(false);

    await click(element);
    expect(presses).toEqual([{ source: "mouse", type: "click" }]);

    // Enter is the adapter's declared alias target: the kit's own key handling
    // reports it, so the host sees "keyboard" without a second prop.
    await pressKey(element, "Enter");
    expect(presses).toHaveLength(2);
    expect(presses[1]?.source).toBe("keyboard");
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// 2. render replaces the element; the press and the ARIA stay the kit's.
// ---------------------------------------------------------------------------

describe("reference idiom: <Button render>", () => {
  it("renders the host's anchor and fires the same press", async () => {
    const onPress = vi.fn();
    const view = render(
      <Button
        onClick={onPress}
        render={(part) => (
          <a {...part} href="/x">
            Save
          </a>
        )}
      />,
    );
    const anchor = view.container.querySelector("a");
    if (!anchor) {
      throw new Error("render did not replace the button with an <a>");
    }
    expect(view.container.querySelector("button")).toBeNull();
    expect(anchor.getAttribute("href")).toBe("/x");
    expect(anchor.textContent).toBe("Save");
    // The element is the host's; the semantics and state are the kit's.
    expect(accessibleRole(anchor)).toBe("link");
    expect(accessibleName(anchor)).toBe("Save");
    expect(anchor.getAttribute("data-state")).toBe("idle");

    await click(anchor);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onPress.mock.calls[0]?.[1]).toMatchObject({ source: "mouse" });

    // A key press on the replaced element still goes through the kit's handler.
    await pressKey(anchor, "Enter");
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(onPress.mock.calls[1]?.[1]).toMatchObject({ source: "keyboard" });
    view.unmount();
  });

  it("keeps the disabled state and the pending state on the host's element", async () => {
    const view = render(
      <Button
        disabled
        render={(part) => <a {...part} href="/x">Save</a>}
      />,
    );
    const anchor = view.container.querySelector("a");
    if (!anchor) {
      throw new Error("render did not replace the button with an <a>");
    }
    expect(anchor.getAttribute("aria-disabled")).toBe("true");
    expect(anchor.getAttribute("data-state")).toBe("disabled");

    // A pending press becomes visible on the same element: the render prop is
    // live, not a one-commit snapshot.
    let resolve!: () => void;
    const pending = render(
      <Button
        render={(part) => <a {...part} href="/x">Save</a>}
        onClick={() => new Promise<void>((done) => (resolve = done))}
      />,
    );
    const pendingAnchor = pending.container.querySelector("a");
    if (!pendingAnchor) {
      throw new Error("render did not replace the pending button");
    }
    await click(pendingAnchor);
    expect(pendingAnchor.getAttribute("aria-busy")).toBe("true");
    expect(pendingAnchor.getAttribute("data-state")).toBe("pending");
    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(pendingAnchor.getAttribute("data-state")).toBe("idle");
    pending.unmount();
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// 3. A component built from usePrimitive + usePart, behaving like the wrapper.
// ---------------------------------------------------------------------------

interface ConfirmButtonProps {
  readonly label: string;
  readonly onConfirm: () => void;
  readonly className?: string | undefined;
}

/**
 * The host's own component: the same instance the generated <Button> keeps, but
 * the element is rendered by the host through usePart. mergeProps is what makes
 * the host's className and the kit's part props coexist.
 */
function ConfirmButton({ label, onConfirm, className }: ConfirmButtonProps) {
  const handle = usePrimitive(buttonPrimitive, { label, onClick: () => onConfirm() });
  return usePart(handle, "root", mergeProps({ "data-compat": "confirm" }, { className, children: label }));
}

describe("reference idiom: usePrimitive + usePart", () => {
  it("renders the generated wrapper's DOM contract and reports its state", async () => {
    const onConfirm = vi.fn();
    const view = render(
      <div>
        <Button label="Save" />
        <ConfirmButton label="Save" onConfirm={onConfirm} className="host-name" />
      </div>,
    );
    const generated = view.container.querySelector("button");
    const custom = view.container.querySelector<HTMLButtonElement>("button[data-compat]");
    if (!generated || !custom) {
      throw new Error("the custom component rendered no button");
    }
    // Same DOM contract as the generated wrapper: the tag, the type, the state
    // and the ARIA that carries it.
    for (const attribute of ["type", "data-state"]) {
      expect(custom.getAttribute(attribute)).toBe(generated.getAttribute(attribute));
    }
    expect(accessibleRole(custom)).toBe(accessibleRole(generated));
    expect(accessibleName(custom)).toBe(accessibleName(generated));
    expect(custom.hasAttribute("aria-busy")).toBe(generated.hasAttribute("aria-busy"));
    expect(custom.hasAttribute("aria-disabled")).toBe(generated.hasAttribute("aria-disabled"));
    // The host's className survives the merge; part props are still there.
    expect(custom.classList.contains("host-name")).toBe(true);
    expect(custom.getAttribute("data-compat")).toBe("confirm");

    // The press path is the kit's: the same activation, the same details.
    await click(custom);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    // A synchronous onPress settles immediately, exactly like the generated
    // wrapper; the pending transition itself is the next test's subject.
    expect(custom.getAttribute("data-state")).toBe("idle");
    view.unmount();
  });

  it("reports the instance state the host asked for and stays live", async () => {
    let resolve!: () => void;
    let seen: { state: string | undefined; pending: boolean } | undefined;
    function PendingProbe() {
      const handle = usePrimitive(buttonPrimitive, {
        label: "Save",
        onClick: () => new Promise<void>((done) => (resolve = done)),
      });
      seen = { state: handle.state.state as string | undefined, pending: handle.state.pending as boolean };
      return usePart(handle, "root", { children: "Save" });
    }
    const view = render(<PendingProbe />);
    const element = view.container.querySelector("button");
    if (!element) {
      throw new Error("the probe rendered no button");
    }
    expect(seen).toMatchObject({ state: "idle", pending: false });
    await click(element);
    expect(seen).toMatchObject({ state: "pending", pending: true });
    await act(async () => {
      resolve();
      await Promise.resolve();
    });
    expect(seen).toMatchObject({ state: "idle", pending: false });
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// 4. Controlled pairs: checked/onCheckedChange and open/onOpenChange, Escape.
// ---------------------------------------------------------------------------

describe("reference idiom: controlled props", () => {
  it("Switch is controlled by checked and reports the request", async () => {
    const onCheckedChange = vi.fn();
    const view = render(
      <Switch label="Notifications" checked={false} onCheckedChange={onCheckedChange} />,
    );
    const element = view.container.querySelector<HTMLElement>('[role="switch"]');
    if (!element) {
      throw new Error("Switch rendered no role=switch element");
    }
    expect(element.getAttribute("aria-checked")).toBe("false");
    await click(element);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    // Controlled: the host owns the value, so the DOM still says what it said.
    expect(element.getAttribute("aria-checked")).toBe("false");

    await view.rerender(
      <Switch label="Notifications" checked={true} onCheckedChange={onCheckedChange} />,
    );
    expect(element.getAttribute("aria-checked")).toBe("true");
    view.unmount();
  });

  it("Dialog reports the trigger and Escape through onOpenChange", async () => {
    const onOpenChange = vi.fn();
    function Controlled() {
      return (
        <Dialog open={false} onOpenChange={onOpenChange}>
          <DialogTrigger>
            <Button>Delete project</Button>
          </DialogTrigger>
          <DialogContent label="Delete project">
            <DialogTitle>Delete project?</DialogTitle>
            <p>This cannot be undone.</p>
          </DialogContent>
        </Dialog>
      );
    }
    const view = render(<Controlled />);
    const trigger = view.container.querySelector("button");
    if (!trigger) {
      throw new Error("DialogTrigger rendered no button");
    }
    await click(trigger);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: "imperative" }));

    // Controlled and still closed: the host has not answered yet.
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[role="dialog"]')?.hasAttribute("hidden") ?? true).toBe(true);

    await view.rerender(
      <Dialog open={true} onOpenChange={onOpenChange}>
        <DialogTrigger>
          <Button>Delete project</Button>
        </DialogTrigger>
        <DialogContent label="Delete project">
          <DialogTitle>Delete project?</DialogTitle>
          <p>This cannot be undone.</p>
        </DialogContent>
      </Dialog>,
    );
    const panel = document.querySelector('[role="dialog"]');
    if (!panel) {
      throw new Error("the open dialog rendered no panel");
    }
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(accessibleName(panel)).toBe("Delete project?");
    // The compound trigger's element is the host's, not the kit's: re-read it
    // after the rerender rather than assuming the node survived (the same
    // convention the compound-overlay tests use).
    const openedTrigger = view.container.querySelector("button");
    if (!openedTrigger) {
      throw new Error("the controlled open state lost the trigger");
    }
    expect(openedTrigger.getAttribute("aria-expanded")).toBe("true");

    // Escape is the same controlled request, with the dismissal's own reason.
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    await settle();
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: "escape-key" }));
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// 5. mergeProps precedence: later wins except where merging is the point.
// ---------------------------------------------------------------------------

describe("reference idiom: mergeProps", () => {
  it("joins className, merges style and lets a later plain prop win", () => {
    const merged = mergeProps(
      { className: "kit", style: { color: "red" }, title: "kit", "aria-label": "Save" },
      { className: "host", style: { marginTop: 4 }, title: "host" },
    );
    expect(merged.className).toBe("kit host");
    expect(merged.style).toEqual({ color: "red", marginTop: 4 });
    expect(merged.title).toBe("host");
    expect(merged["aria-label"]).toBe("Save");

    // An undefined later value does not clobber the earlier one.
    const kept = mergeProps({ title: "kit" }, { title: undefined });
    expect(kept.title).toBe("kit");
  });

  it("wraps handlers so the kit's runs first and the host's second", () => {
    const order: string[] = [];
    const merged = mergeProps(
      { onClick: () => order.push("kit") },
      { onClick: () => order.push("host") },
    );
    const event = new MouseEvent("click");
    merged.onClick?.(event);
    expect(order).toEqual(["kit", "host"]);
  });

  it("chains refs instead of replacing one", () => {
    const box: { current: Element | null } = { current: null };
    const callback = vi.fn();
    const merged = mergeProps({ ref: box }, { ref: callback });
    const element = document.createElement("button");
    merged.ref?.(element);
    expect(box.current).toBe(element);
    expect(callback).toHaveBeenCalledWith(element);
  });

  it("is the merge the primitive layer uses for a part's props", async () => {
    const onClick = vi.fn();
    const view = render(
      <Button
        label="Save"
        onClick={onClick}
        render={(part) => {
          const merged = mergeProps(part, { className: "host" });
          return (
            <a {...merged} href="/x">
              Save
            </a>
          );
        }}
      />,
    );
    const anchor = view.container.querySelector("a");
    if (!anchor) {
      throw new Error("render did not replace the button");
    }
    // The host's class joined the part's props, and the part's state survived.
    expect(anchor.classList.contains("host")).toBe(true);
    expect(anchor.getAttribute("data-state")).toBe("idle");
    await click(anchor);
    expect(onClick).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// 6. A compound menu, opened from the keyboard, reporting its selection.
// ---------------------------------------------------------------------------

describe("reference idiom: compound Menu", () => {
  it("opens from the keyboard and reports the selected value", async () => {
    const onAction = vi.fn();
    const onOpenChange = vi.fn();
    const view = render(
      <Menu onAction={onAction} onOpenChange={onOpenChange} label="Editor">
        <MenuTrigger>Edit</MenuTrigger>
        <MenuContent>
          <MenuItem value="undo" shortcut="Mod+Z">
            Undo
          </MenuItem>
          <MenuItem value="redo">Redo</MenuItem>
        </MenuContent>
      </Menu>,
    );
    const trigger = view.container.querySelector("button");
    if (!trigger) {
      throw new Error("MenuTrigger rendered no button");
    }
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(accessibleName(trigger)).toBe("Edit");

    // The trigger is a real button, so it is reachable and Enter is not claimed.
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    const enter = await pressKey(trigger, "Enter");
    expect(enter.defaultPrevented).toBe(false);
    // jsdom has no default actions: the browser's native Enter-to-click is the
    // one step the test performs explicitly, after proving the key was free.
    await click(trigger);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    const panel = document.querySelector<HTMLElement>('[role="menu"]:not([data-depth])');
    if (!panel) {
      throw new Error("the open menu rendered no panel");
    }
    expect(panel.getAttribute("data-state")).toBe("open");
    expect(panel.hasAttribute("hidden")).toBe(false);
    checkAria(panel, [{ selector: '[role="menuitem"]', count: 2 }]);

    // Arrow keys move the roving focus; Enter activates the focused command.
    const first = panel.querySelector<HTMLElement>('[data-value="undo"]');
    const second = panel.querySelector<HTMLElement>('[data-value="redo"]');
    if (!first || !second) {
      throw new Error("the menu items are not in the panel");
    }
    first.focus();
    await pressKey(first, "ArrowDown");
    expect(document.activeElement).toBe(second);
    await pressKey(second, "Enter");
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith("redo");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    view.unmount();
  });
});

// ---------------------------------------------------------------------------
// 7. Cross-adapter: the same example file, the same accessible tree.
// ---------------------------------------------------------------------------

/** The two adapters' elements, defined once for this file. */
const CompatButton = UiButtonElement;
const CompatSwitch = UiSwitchElement;

/**
 * The accessible tree as role + name + state, read with @bevelo/testing's
 * reader (which re-exports core's accessibleRole/accessibleName), so the check
 * is against the same derivation the component tests use.
 */
function accessibleTree(root: ParentNode): string[] {
  const elements: Element[] = [
    ...(root instanceof Element ? [root] : []),
    ...root.querySelectorAll("*"),
  ];
  const states = [
    "aria-checked",
    "aria-disabled",
    "aria-expanded",
    "aria-busy",
    "aria-pressed",
    "aria-selected",
  ] as const;
  const tree: string[] = [];
  for (const element of elements) {
    const role = accessibleRole(element);
    if (role === undefined) {
      continue;
    }
    const state = states
      .map((attribute) => {
        const value = element.getAttribute(attribute);
        return value === null ? null : attribute + "=" + value;
      })
      .filter((value): value is string => value !== null)
      .join(",");
    tree.push(state === "" ? role + ":" + accessibleName(element) : role + "[" + state + "]:" + accessibleName(element));
  }
  return tree;
}

describe("cross-adapter: the same example through React and web", () => {
  it("produces the same accessible tree", async () => {
    // React: the example file's own props through the React adapter.
    const view = render(
      <div>
        <Button label={settingsRow.save.label} />
        <Switch label={settingsRow.notify.label} checked={settingsRow.notify.checked} />
      </div>,
    );
    const reactTree = accessibleTree(view.container);
    checkAria(view.container);

    // Web: the same props, set as custom-element properties. The example file is
    // the source of both, so the comparison is not against hand-copied values.
    const host = document.createElement("div");
    document.body.append(host);
    const save = new CompatButton();
    save.label = settingsRow.save.label;
    const notify = new CompatSwitch();
    notify.label = settingsRow.notify.label;
    notify.checked = settingsRow.notify.checked;
    host.append(save, notify);
    flush();
    const webTree = accessibleTree(host);
    checkAria(host);

    expect(webTree).toEqual(reactTree);
    expect(reactTree).toEqual([
      "button:Save",
      "switch[aria-checked=true]:Notifications",
    ]);
    view.unmount();
    host.remove();
  });
});

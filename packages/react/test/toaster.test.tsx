// The overlay host renders the confirm dialogs and entries registered with an
// overlays registry.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createConfirm } from "../src/alert-dialog";
import { OverlayHost, createOverlays } from "../src/overlays";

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

function click(target: Element): void {
  act(() => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

describe("OverlayHost", () => {
  it("asks a confirm question through a dialog and resolves with the answer", async () => {
    const overlays = createOverlays();
    const confirm = createConfirm(overlays);
    render(<OverlayHost overlays={overlays} />);
    let answer: Promise<boolean> | undefined;
    act(() => {
      answer = confirm({ title: "Delete Acme?", description: "This cannot be undone.", confirmLabel: "Delete", cancelLabel: "Keep" });
    });
    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Delete Acme?");
    const del = [...document.querySelectorAll("button")].find((b) => b.textContent === "Delete") as HTMLElement;
    click(del);
    await expect(answer).resolves.toBe(true);
    expect(overlays.entries()).toEqual([]);
  });

  it("answers no when there is no host to ask through", async () => {
    const overlays = createOverlays();
    const confirm = createConfirm({ overlays });
    await expect(confirm({ title: "Anyone?" })).resolves.toBe(false);
  });

  it("renders entries through renderEntry and drops removed ones", () => {
    const overlays = createOverlays();
    const view = render(
      <OverlayHost overlays={overlays} renderEntry={(entry) => <p key={entry.id}>{`${entry.type}:${String(entry.data)}`}</p>} />,
    );
    let remove: (() => void) | undefined;
    act(() => {
      remove = overlays.add("custom", "hello");
      overlays.add("custom", "fixed", "fixed-id");
    });
    expect([...view.container.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["custom:hello", "custom:fixed"]);
    act(() => remove?.());
    act(() => overlays.remove("fixed-id"));
    act(() => overlays.remove("not-there"));
    expect(view.container.querySelectorAll("p").length).toBe(0);
  });
});

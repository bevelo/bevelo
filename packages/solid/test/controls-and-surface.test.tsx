// Behavioural tests for Solid components: SegmentedControl,
// ToggleGroup, PasswordInput, Textarea, TokenInput, FileInput, and DialogSurface.

import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createAttributePreference } from "@bevelo/core";
import { DialogSurface } from "../src/dialog-view";
import { FileInput } from "../src/file-input";
import { PasswordInput } from "../src/password-input";
import { Preferences, usePreference } from "../src/preferences";
import { SegmentedControl } from "../src/segmented-control";
import { Textarea } from "../src/textarea";
import { ToggleGroup } from "../src/toggle-group";
import { TokenInput } from "../src/token-input";

let dispose: (() => void) | undefined;

function mountSolid(view: () => JSX.Element): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  dispose = render(view, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
});

describe("Solid missing component behaviors", () => {
  it("SegmentedControl switches checked option via keyboard arrows", () => {
    const onChange = vi.fn();
    const root = mountSolid(() => (
      <SegmentedControl
        label="Density"
        defaultValue="compact"
        items={[
          { value: "compact", label: "Compact" },
          { value: "cozy", label: "Cozy" },
        ]}
        onChange={onChange}
      />
    ));
    const radios = [...root.querySelectorAll<HTMLElement>('[role="radio"]')];
    radios[0]?.focus();
    radios[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(radios[1]?.getAttribute("aria-checked")).toBe("true");
    expect(onChange).toHaveBeenCalledWith(
      "cozy",
      expect.objectContaining({ reason: "list-navigation" }),
    );
  });

  it("ToggleGroup toggles items in multiple mode", () => {
    const onChange = vi.fn();
    const root = mountSolid(() => (
      <ToggleGroup
        type="multiple"
        defaultValue={["left"]}
        items={[
          { value: "left", label: "Left" },
          { value: "right", label: "Right" },
        ]}
        onChange={onChange}
      />
    ));
    const buttons = [...root.querySelectorAll<HTMLButtonElement>("button")];
    buttons[1]?.click();
    expect(buttons[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(onChange).toHaveBeenLastCalledWith(["left", "right"], expect.objectContaining({ reason: expect.any(String) }));
  });

  it("PasswordInput toggles input visibility type between password and text", () => {
    const root = mountSolid(() => <PasswordInput label="Secret" defaultValue="hunter2" />);
    const input = root.querySelector("input") as HTMLInputElement;
    expect(input.type).toBe("password");
    const toggle = root.querySelector("button") as HTMLButtonElement;
    toggle.click();
    expect(input.type).toBe("text");
  });

  it("Textarea updates character counter and clears content", () => {
    const onChange = vi.fn();
    const root = mountSolid(() => (
      <Textarea label="Notes" defaultValue="hi" maxLength={50} showCount clearable onChange={onChange} />
    ));
    expect(root.textContent).toContain("2 / 50");
    const field = root.querySelector("textarea") as HTMLTextAreaElement;
    field.value = "hello";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.textContent).toContain("5 / 50");
    expect(onChange).toHaveBeenCalledWith("hello");
    const clearBtn = root.querySelector<HTMLButtonElement>("[data-clear]");
    expect(clearBtn).not.toBeNull();
    clearBtn?.click();
    expect(field.value).toBe("");
  });

  it("TokenInput renders chips and removes one via its remove button", () => {
    const onChange = vi.fn();
    const root = mountSolid(() => (
      <TokenInput
        label="Tags"
        tokens={[
          { id: "ts", label: "TypeScript" },
          { id: "solid", label: "Solid" },
        ]}
        onChange={onChange}
      />
    ));
    expect(root.textContent).toContain("TypeScript");
    const removeBtn = root.querySelector<HTMLButtonElement>('[data-part="input-token-remove"]');
    expect(removeBtn).not.toBeNull();
    removeBtn?.click();
    expect(onChange).toHaveBeenCalledWith([{ id: "solid", label: "Solid" }]);
  });

  it("FileInput renders accessible upload trigger and rejects mismatched extensions", () => {
    const onReject = vi.fn();
    const root = mountSolid(() => <FileInput label="Upload doc" accept=".png" onReject={onReject} />);
    const region = root.querySelector('[aria-label="Upload doc"]');
    expect(region).not.toBeNull();
    const input = root.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    Object.defineProperty(input, "files", { value: [badFile], configurable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onReject).toHaveBeenCalled();
  });

  it("DialogSurface exposes alertdialog confirmation semantics", () => {
    const onConfirm = vi.fn();
    mountSolid(() => (
      <DialogSurface
        alert
        options={() => ({
          open: true,
          modal: true,
          dismissible: false,
          initialFocus: "panel",
          label: "Confirm archive",
          id: "solid-dlg-surface",
          description: "Move to archive",
          confirmLabel: "Archive",
          cancelLabel: "Cancel",
          onConfirm,
        })}
        children={() => undefined}
        host={() => ({})}
      />
    ));
    const dialog = document.body.querySelector('[role="alertdialog"]');
    expect(dialog?.getAttribute("aria-describedby")).toBe("solid-dlg-surface-description");
    const confirmBtn = [...document.body.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Archive",
    );
    confirmBtn?.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("Preferences writes data attributes and usePreference reads active preference state", () => {
    const pref = createAttributePreference({
      key: "solid-test-density",
      attribute: "data-density",
      values: ["compact", "comfortable"] as const,
      defaultValue: "compact",
    });
    const root = mountSolid(() => (
      <Preferences preferences={[pref]}>
        <span>{usePreference(pref)()}</span>
      </Preferences>
    ));
    const host = root.querySelector('[data-slot="preferences"]');
    expect(host?.getAttribute("data-density")).toBe("compact");
    expect(root.textContent).toContain("compact");
  });
});

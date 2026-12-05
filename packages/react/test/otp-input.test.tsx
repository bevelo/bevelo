// The OTP input on React: one real field under the slots it draws, changes
// reported with their reason and refusable, the completion report, a
// controller, a form reset, and the slots drawn from the field.

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSeparator,
  OTPInputSlot,
  createOTPInputController,
} from "../src/otp-input";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: ReactNode): HTMLDivElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return container;
}

afterEach(() => {
  document.body.innerHTML = "";
});

const field = (root: ParentNode) => root.querySelector<HTMLInputElement>('[data-slot="otp-input-control"]')!;
const shown = (root: ParentNode) =>
  [...root.querySelectorAll('[data-slot="otp-input-slot"]')].map((slot) => slot.textContent ?? "").join("");

function type(input: HTMLInputElement, text: string): void {
  act(() => {
    input.value = text;
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  });
}

function paste(input: HTMLInputElement, text: string): void {
  const event = new Event("paste", { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, "clipboardData", { value: { getData: () => text } });
  act(() => {
    input.dispatchEvent(event);
  });
}

describe("OTPInput", () => {
  it("renders one field for the whole code, with the slots drawn and hidden from the tree", () => {
    const host = render(<OTPInput maxLength={6} groupSize={3} name="code" />);
    const root = host.querySelector('[data-slot="otp-input"]')!;
    expect(root.getAttribute("role")).toBeNull();
    const input = field(host);
    expect(input.type).toBe("text");
    expect(input.getAttribute("autocomplete")).toBe("one-time-code");
    expect(input.getAttribute("inputmode")).toBe("numeric");
    expect(input.getAttribute("maxlength")).toBe("6");
    expect(input.getAttribute("minlength")).toBe("6");
    expect(input.getAttribute("pattern")).toBe("[0-9]{6}");
    expect(input.getAttribute("aria-label")).toBe("Verification code");
    expect(input.name).toBe("code");
    expect(host.querySelectorAll('[data-slot="otp-input-slot"]')).toHaveLength(6);
    expect(host.querySelectorAll('[data-slot="otp-input-group"]')).toHaveLength(2);
    expect(host.querySelector('[data-slot="otp-input-separator"]')?.getAttribute("aria-hidden")).toBe("true");
    for (const slot of host.querySelectorAll('[data-slot="otp-input-slot"]')) {
      expect(slot.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("reports typing with its reason, draws it in the slots, and reports the full code once", () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const host = render(<OTPInput maxLength={4} onChange={onChange} onComplete={onComplete} />);
    type(field(host), "12");
    expect(onChange).toHaveBeenLastCalledWith("12", expect.objectContaining({ reason: "input-change" }));
    expect(shown(host)).toBe("12");
    expect(onComplete).not.toHaveBeenCalled();
    type(field(host), "1234");
    expect(onComplete).toHaveBeenCalledWith("1234", expect.objectContaining({ reason: "input-change" }));
    expect(host.querySelector('[data-slot="otp-input"]')?.hasAttribute("data-complete")).toBe(true);
  });

  it("puts back text the code doesn't take, and a change the host cancels", () => {
    const host = render(
      <OTPInput
        maxLength={6}
        onChange={(value, details) => {
          if (value.includes("5")) details.cancel();
        }}
      />,
    );
    type(field(host), "12a");
    expect(field(host).value).toBe("");
    type(field(host), "1234");
    type(field(host), "12345");
    expect(field(host).value).toBe("1234");
    expect(shown(host)).toBe("1234");
  });

  it("cleans a pasted code: spaces, dashes and full-width digits", () => {
    const onChange = vi.fn();
    const host = render(<OTPInput maxLength={6} onChange={onChange} />);
    paste(field(host), "１２３-456");
    expect(field(host).value).toBe("123456");
    expect(onChange).toHaveBeenLastCalledWith("123456", expect.objectContaining({ reason: "paste" }));
    paste(field(host), "Your code is 999999");
    expect(field(host).value).toBe("123456");
  });

  it("writes and clears the code through a controller", () => {
    const controller = createOTPInputController();
    const onComplete = vi.fn();
    const host = render(<OTPInput maxLength={6} controller={controller} onComplete={onComplete} />);
    act(() => {
      expect(controller.setValue("65-43-21")).toBe(true);
    });
    expect(field(host).value).toBe("654321");
    expect(onComplete).toHaveBeenCalledWith("654321", expect.objectContaining({ reason: "imperative" }));
    act(() => {
      controller.clear();
    });
    expect(shown(host)).toBe("");
  });

  it("starts from defaultValue and returns to it on a form reset", async () => {
    const host = render(
      <form>
        <OTPInput maxLength={6} defaultValue="123" />
      </form>,
    );
    expect(field(host).value).toBe("123");
    type(field(host), "12345");
    await act(async () => {
      host.querySelector("form")!.reset();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(field(host).value).toBe("123");
    expect(shown(host)).toBe("123");
  });

  it("follows a controlled code", () => {
    const view = (value: string) => <OTPInput maxLength={4} value={value} />;
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(view("12")));
    expect(field(container).value).toBe("12");
    act(() => root.render(view("1234")));
    expect(field(container).value).toBe("1234");
    expect(shown(container)).toBe("1234");
  });

  it("composes the parts the host places, with a slot's state", () => {
    const host = render(
      <OTPInput maxLength={3} defaultValue="7" aria-label="Invite code">
        <OTPInputGroup>
          {[0, 1, 2].map((index) => (
            <OTPInputSlot key={index} index={index} render={<span />}>
              {(slot) => slot.char ?? "_"}
            </OTPInputSlot>
          ))}
        </OTPInputGroup>
        <OTPInputSeparator />
      </OTPInput>,
    );
    expect(shown(host)).toBe("7__");
    expect(host.querySelector('[data-slot="otp-input-slot"]')?.tagName).toBe("SPAN");
    expect(field(host).getAttribute("aria-label")).toBe("Invite code");
  });
});
